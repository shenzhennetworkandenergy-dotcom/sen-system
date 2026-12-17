begin;

alter table public.order_courier_deliveries
  alter column handed_off_at drop not null,
  add column is_demo boolean not null default false;
alter table public.order_courier_events drop constraint order_courier_events_stage_check;
alter table public.order_courier_events add constraint order_courier_events_stage_check
  check (stage in ('booked','handed_off','in_transit','out_for_delivery','delivered','on_hold','returned'));

-- Reserve the invoice before calling the carrier. A timeout must never enable a second POST.
create table public.steadfast_bookings (
  order_id uuid primary key references public.sales_orders(id) on delete restrict,
  attempt_id uuid not null unique default gen_random_uuid(),
  requested_by uuid not null references public.profiles(id),
  requested_at timestamptz not null default now(),
  invoice text not null unique,
  parcel jsonb not null,
  weight_kg numeric(6,3) not null check (weight_kg > 0),
  is_demo boolean not null,
  completed_at timestamptz,
  reconciled_by uuid references public.profiles(id)
);
alter table public.steadfast_bookings enable row level security;
revoke all on public.steadfast_bookings from public, anon, authenticated, service_role;
grant select on public.steadfast_bookings to service_role;

-- Both the preview and the reservation use the assigned order's delivery snapshot.
create function public.steadfast_parcel_details(actor_id uuid, assignment_key uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'orderId', sale.id, 'invoice', sale.order_number, 'pending', task.status = 'PENDING',
    'name', item.customer_name_snapshot, 'phone', item.customer_phone_snapshot,
    'address', item.customer_address_snapshot,
    'items', (select string_agg(line.product_name_snapshot || ' × ' || trim_scale(line.quantity)::text, ', ' order by line.id)
              from public.sales_order_items line where line.order_id = sale.id and line.quantity > 0)
  )
  from public.eps_paid_fulfilments job
  join public.work_scheduler_assignments task on task.id = job.assignment_id
  join public.work_scheduler_items item on item.id = task.work_item_id
  join public.profiles employee on employee.id = task.effective_profile_id
  join public.sales_orders sale on sale.id = job.order_id
  join public.eps_payment_attempts attempt on attempt.id = job.attempt_id and attempt.order_id = sale.id
  join public.sale_payments payment on payment.id = attempt.sale_payment_id and payment.order_id = sale.id
  join public.sales_stock_out_requests stock on stock.id = job.stock_out_request_id and stock.sales_order_id = sale.id
  where task.id = assignment_key and employee.id = actor_id and job.status = 'assigned'
    and employee.role = 'employee' and employee.status = 'active' and employee.archived_at is null
    and sale.status not in ('draft','cancelled') and sale.payment_status = 'paid'
    and attempt.status = 'paid' and not attempt.test_mode and payment.status = 'received'
    and stock.status = 'fully_released'
    and exists (select from public.employee_portal_permissions_for_profile(employee.id)
                where permission_key = 'inventory.release_sales_stock')
    and exists (select from public.profile_warehouse_assignments membership
                join public.warehouses w on w.id = membership.warehouse_id and w.is_active
                where membership.profile_id = employee.id and membership.warehouse_id = sale.fulfillment_warehouse_id
                  and membership.is_active and membership.ended_at is null)
$$;

create function public.reserve_steadfast_parcel(actor_id uuid, assignment_key uuid, order_key uuid,
  expected_parcel jsonb, parcel_weight numeric, demo boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  snapshot jsonb;
  token uuid;
begin
  perform id from public.work_scheduler_assignments where id = assignment_key and effective_profile_id = actor_id
    and status = 'PENDING' for share;
  if not found then raise exception using errcode = '42501', message = 'Open assigned work is required.'; end if;
  perform id from public.sales_orders where id = order_key and status not in ('cancelled','draft','delivered') for update;
  if not found then raise exception using errcode = '42501', message = 'Order is not available.'; end if;
  snapshot := public.steadfast_parcel_details(actor_id, assignment_key);
  if snapshot is null or snapshot->>'orderId' <> order_key::text or snapshot is distinct from expected_parcel then
    raise exception using errcode = '42501', message = 'Check delivery details and permissions.';
  end if;
  if exists (select from public.order_courier_deliveries where order_id = order_key) then
    raise exception using errcode = '23505', message = 'Courier already linked.';
  end if;
  insert into public.steadfast_bookings (order_id, requested_by, invoice, parcel, weight_kg, is_demo)
  values (order_key, actor_id, snapshot->>'invoice', snapshot, parcel_weight, demo)
  returning attempt_id into token;
  return token;
end;
$$;

create function public.finish_steadfast_parcel(order_key uuid, attempt_key uuid, carrier_id text,
  carrier_code text, carrier_path text, rejected boolean default false, reviewer uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  booking public.steadfast_bookings%rowtype;
  recorded timestamptz := clock_timestamp();
begin
  perform id from public.sales_orders where id = order_key for update;
  select * into booking from public.steadfast_bookings where order_id = order_key and attempt_id = attempt_key for update;
  if not found or booking.completed_at is not null then
    raise exception using errcode = '22023', message = 'Check the existing booking.';
  end if;
  if reviewer is not null and (rejected or booking.requested_at > now() - interval '2 minutes'
    or not exists (select from public.profiles where id = reviewer and role = 'admin'
                   and status = 'active' and archived_at is null)) then
    raise exception using errcode = '42501', message = 'Admin review not available.';
  end if;
  if rejected then
    delete from public.steadfast_bookings where attempt_id = attempt_key;
    return;
  end if;
  if carrier_id is null or carrier_id !~ '^[1-9][0-9]{0,23}$' then
    raise exception using errcode = '22023', message = 'Invalid consignment ID.';
  end if;
  insert into public.order_courier_deliveries(order_id, tracking_code, tracking_path, consignment_id, is_demo)
    values (order_key, carrier_code, carrier_path, carrier_id, booking.is_demo);
  insert into public.order_courier_events(order_id, stage, recorded_at, recorded_by)
    values (order_key, 'booked', recorded, coalesce(reviewer, booking.requested_by));
  update public.steadfast_bookings set completed_at = recorded, reconciled_by = reviewer where attempt_id = attempt_key;
end;
$$;

-- Keep existing authorization, tracking corrections for manual bookings and status rules.
alter function public.record_order_courier_update(uuid,uuid,uuid,text,text,text,text,text)
  rename to record_manual_courier_update;
revoke all on function public.record_manual_courier_update(uuid,uuid,uuid,text,text,text,text,text) from service_role;

create function public.record_order_courier_update(actor_id uuid, order_key uuid, assignment_key uuid,
  requested_code text, requested_path text, requested_consignment text, requested_stage text, requested_location text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  delivery public.order_courier_deliveries%rowtype;
  recorded timestamptz;
begin
  perform id from public.sales_orders where id = order_key for update;
  if exists (select from public.steadfast_bookings where order_id = order_key) then
    select * into delivery from public.order_courier_deliveries where order_id = order_key;
    if not found or requested_stage is null then
      raise exception using errcode = '22023', message = 'An automatic booking already exists. Refresh the order.';
    end if;
    if assignment_key is not null and (public.steadfast_parcel_details(actor_id, assignment_key)->>'orderId')
        is distinct from order_key::text then
      raise exception using errcode = '42501', message = 'Delivery permission required.';
    end if;
    if requested_stage = 'handed_off' then
      -- Validate the actor and released payment via the existing no-change path.
      perform public.record_manual_courier_update(actor_id, order_key, assignment_key,
        delivery.tracking_code, delivery.tracking_path, delivery.consignment_id, null, null);
      if delivery.handed_off_at is null then
        recorded := clock_timestamp();
        update public.order_courier_deliveries set handed_off_at = recorded, updated_at = recorded where order_id = order_key;
        insert into public.order_courier_events(order_id, stage, recorded_at, recorded_by)
          values (order_key, 'handed_off', recorded, actor_id);
      end if;
      return;
    end if;
    if delivery.handed_off_at is null then
      raise exception using errcode = '22023', message = 'Confirm courier handoff first.';
    end if;
  end if;
  perform public.record_manual_courier_update(actor_id, order_key, assignment_key,
    requested_code, requested_path, requested_consignment, requested_stage, requested_location);
end;
$$;

revoke all on function public.steadfast_parcel_details(uuid,uuid),
  public.reserve_steadfast_parcel(uuid,uuid,uuid,jsonb,numeric,boolean),
  public.finish_steadfast_parcel(uuid,uuid,text,text,text,boolean,uuid),
  public.record_order_courier_update(uuid,uuid,uuid,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.steadfast_parcel_details(uuid,uuid),
  public.reserve_steadfast_parcel(uuid,uuid,uuid,jsonb,numeric,boolean),
  public.finish_steadfast_parcel(uuid,uuid,text,text,text,boolean,uuid),
  public.record_order_courier_update(uuid,uuid,uuid,text,text,text,text,text) to service_role;

notify pgrst, 'reload schema';
commit;
