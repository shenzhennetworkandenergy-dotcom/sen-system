begin;

-- Unlike EPS, a staff sale can be assigned before the invoice, Stock Out,
-- payment or challan exists. One live delivery per sale.
create table public.sale_delivery_jobs (
  order_id uuid primary key references public.sales_orders(id),
  reserved_by uuid not null references public.profiles(id),
  reserved_at timestamptz not null default now(),
  assignment_id uuid unique references public.work_scheduler_assignments(id),
  courier_packed_at timestamptz
);
alter table public.sale_delivery_jobs enable row level security;
revoke all on public.sale_delivery_jobs from public, anon, authenticated, service_role;
grant select on public.sale_delivery_jobs to service_role;

-- Same eligibility as online orders. Recheck this at handoff after any reassignment.
create view public.sale_delivery_staff with (security_invoker = true) as
select m.profile_id, m.warehouse_id, m.is_primary
from public.profile_warehouse_assignments m
join public.warehouses w on w.id = m.warehouse_id and w.is_active
join public.profiles p on p.id = m.profile_id and p.role = 'employee'
  and p.status = 'active' and p.archived_at is null
where m.is_active and m.ended_at is null and exists (
  select from public.employee_portal_permissions_for_profile(m.profile_id)
  where permission_key = 'inventory.release_sales_stock'
);
revoke all on public.sale_delivery_staff from public, anon, authenticated, service_role;

-- Sales only. Neither checkout nor printing a document invokes this function.
create function public.confirm_sale_for_delivery(actor_profile_id uuid, requested_order_id uuid, retry_only boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare
  sale public.sales_orders%rowtype;
  staff_id uuid;
  task_id uuid := gen_random_uuid();
  item_id uuid := gen_random_uuid();
  schedule_id uuid := gen_random_uuid();
  today date := (now() at time zone 'Asia/Dhaka')::date;
  shipping jsonb;
  recipient text;
  phone text;
  address text;
begin
  perform public.assert_actor_permission(actor_profile_id, 'sales.reserve_stock');
  select * into strict sale from public.sales_orders where id = requested_order_id for update;
  if retry_only then
    if sale.status in ('draft','cancelled','shipped','delivered') or not exists (
      select from public.sale_delivery_jobs where order_id = sale.id and assignment_id is null
    ) then raise exception 'This sale is not waiting for assignment.'; end if;
  else
    perform public.confirm_sales_order(actor_profile_id, sale.id);
    if exists (select from public.eps_checkout_requests where order_id = sale.id)
       or exists (select from public.eps_payment_attempts where order_id = sale.id)
       or not exists (select from public.profiles where id = sale.created_by and role in ('admin','employee'))
    then return 'excluded'; end if;
    insert into public.sale_delivery_jobs (order_id, reserved_by) values (sale.id, actor_profile_id);
  end if;

  select staff.profile_id into staff_id from public.sale_delivery_staff staff
  where staff.warehouse_id = sale.fulfillment_warehouse_id
  order by staff.is_primary desc, (
    select max(job.reserved_at) from public.sale_delivery_jobs job
    join public.work_scheduler_assignments t on t.id = job.assignment_id
    where t.scheduled_profile_id = staff.profile_id
  ) asc nulls first, staff.profile_id limit 1;
  if staff_id is null then return 'waiting'; end if;

  shipping := sale.shipping_address_snapshot;
  select coalesce(nullif(btrim(shipping->>'recipient_name'), ''), nullif(btrim(p.full_name), ''), 'Customer'),
    coalesce(nullif(btrim(shipping->>'phone'), ''), nullif(btrim(p.phone), ''))
  into recipient, phone from public.profiles p where p.id = sale.customer_profile_id;
  address := nullif(concat_ws(', ', nullif(btrim(shipping->>'address_line_1'), ''),
    nullif(btrim(shipping->>'address_line_2'), ''), nullif(btrim(shipping->>'area'), ''),
    nullif(btrim(shipping->>'city'), ''), nullif(btrim(shipping->>'region'), ''),
    nullif(btrim(shipping->>'postal_code'), ''), nullif(btrim(shipping->>'country_code'), '')), '');

  insert into public.work_scheduler_items(id, title, description, work_type, customer_label,
    reference_label, delivery_for, customer_id, customer_name_snapshot, customer_phone_snapshot,
    customer_address_snapshot, created_by)
  values (item_id, left('Deliver ' || sale.order_number, 160),
    'Check the delivery address and pack the listed items. Complete Stock Out before the Steadfast handoff.',
    'PRODUCT_DELIVERY', left(recipient, 200), left(sale.order_number, 200), 'CUSTOMER',
    sale.customer_profile_id, recipient, phone, address, actor_profile_id);
  insert into public.work_scheduler_schedules(id, work_item_id, schedule_type, start_date, end_date, created_by)
  values (schedule_id, item_id, 'ONE_TIME', today, today, actor_profile_id);
  insert into public.work_scheduler_rotation_members(schedule_id, profile_id, position)
  values (schedule_id, staff_id, 1);
  insert into public.work_scheduler_assignments(id, work_item_id, schedule_id, occurrence_date,
    scheduled_profile_id, effective_profile_id)
  values (task_id, item_id, schedule_id, today, staff_id, staff_id);
  update public.sale_delivery_jobs set assignment_id = task_id where order_id = sale.id;
  return 'assigned';
end;
$$;

-- Preserve the historical task and report, but do not leave a cancelled
-- delivery in the pending badge or let a reactivated draft use its old task.
create function public.close_cancelled_sale_delivery() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  old_task uuid;
begin
  delete from public.sale_delivery_jobs where order_id = new.id returning assignment_id into old_task;
  if old_task is not null then
    update public.work_scheduler_assignments set status = 'UNABLE_TO_COMPLETE',
      report_note = 'Sale cancelled. Do not dispatch.', reported_at = now(), updated_at = now()
      where id = old_task and status = 'PENDING';
    update public.work_scheduler_items set description = 'Sale cancelled. Do not dispatch.'
      where id = (select work_item_id from public.work_scheduler_assignments where id = old_task);
  end if;
  return new;
end;
$$;
create trigger close_cancelled_sale_delivery after update of status on public.sales_orders
for each row when (new.status = 'cancelled' and old.status <> new.status)
execute function public.close_cancelled_sale_delivery();

-- Resolve the current invoice and release on read. Revisions cannot create
-- new tasks or unlock handoff against an out-of-date Stock Out request.
create view public.delivery_work with (security_invoker = true) as
select job.*, task.effective_profile_id, task.occurrence_date, task.status as task_status,
  sale.customer_profile_id, sale.order_number, sale.status as order_status, sale.payment_status,
  sale.fulfillment_warehouse_id, stock.id as request_id, stock.status as request_status,
  stock.invoice_revision_pending, invoice.document_number as invoice_number,
  (select d.id from public.sale_documents d where d.order_id = sale.id
    and d.document_type = 'delivery_challan' and d.status = 'generated'
    order by d.revision_number desc limit 1) as challan_id
from (
  select order_id, assignment_id, courier_packed_at, reserved_at as queued_at, 'sales' as source
  from public.sale_delivery_jobs
  union all
  select order_id, assignment_id, courier_packed_at, paid_at, 'eps'
  from public.eps_paid_fulfilments where status = 'assigned'
) job
join public.sales_orders sale on sale.id = job.order_id
join public.work_scheduler_assignments task on task.id = job.assignment_id
left join public.sales_stock_out_requests stock on stock.sales_order_id = sale.id
  and stock.warehouse_id = sale.fulfillment_warehouse_id
left join public.sale_documents invoice on invoice.id = stock.current_invoice_document_id
  and invoice.status = 'generated';
revoke all on public.delivery_work from public, anon, authenticated;
grant select on public.delivery_work to service_role;

create function public.mark_delivery_packed(actor_id uuid, assignment_key uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  sale_id uuid;
begin
  if not exists (select from public.sale_delivery_jobs where assignment_id = assignment_key) then
    return public.mark_eps_courier_packed(actor_id, assignment_key);
  end if;
  select job.order_id into sale_id from public.delivery_work job
    join public.sale_delivery_staff staff on staff.profile_id = job.effective_profile_id
      and staff.warehouse_id = job.fulfillment_warehouse_id
    join public.work_scheduler_assignments task on task.id = job.assignment_id
    where job.source = 'sales' and job.assignment_id = assignment_key and staff.profile_id = actor_id
      and job.task_status = 'PENDING' and job.order_status not in ('draft','cancelled','shipped','delivered')
      and job.request_status is distinct from 'cancelled' and job.invoice_revision_pending is not true
    for share of task;
  if sale_id is null then raise exception using errcode = '42501', message = 'Packing not permitted.'; end if;
  update public.sale_delivery_jobs set courier_packed_at = coalesce(courier_packed_at, clock_timestamp())
    where order_id = sale_id and assignment_id = assignment_key;
  return sale_id;
end;
$$;

-- The existing parcel API sends zero COD. Never treat an unpaid/credit sale
-- as prepaid. For those, manual tracking is available after physical release.
alter function public.steadfast_parcel_details(uuid,uuid) rename to eps_steadfast_parcel_details;
revoke all on function public.eps_steadfast_parcel_details(uuid,uuid) from service_role;
create function public.steadfast_parcel_details(actor_id uuid, assignment_key uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(public.eps_steadfast_parcel_details(actor_id, assignment_key), (
    select jsonb_build_object(
      'orderId', job.order_id, 'invoice', job.order_number, 'pending', job.task_status = 'PENDING',
      'name', item.customer_name_snapshot, 'phone', item.customer_phone_snapshot,
      'address', item.customer_address_snapshot,
      'items', (select string_agg(line.product_name_snapshot || ' × ' || trim_scale(line.quantity)::text,
                ', ' order by line.id) from public.sales_order_items line
                where line.order_id = job.order_id and line.quantity > 0)
    ) from public.delivery_work job
    join public.work_scheduler_assignments task on task.id = job.assignment_id
    join public.work_scheduler_items item on item.id = task.work_item_id
    join public.sale_delivery_staff staff on staff.profile_id = job.effective_profile_id
      and staff.warehouse_id = job.fulfillment_warehouse_id
    where job.assignment_id = assignment_key and staff.profile_id = actor_id and job.source = 'sales'
      and job.order_status not in ('draft','cancelled') and job.payment_status = 'paid'
      and job.request_status = 'fully_released' and not job.invoice_revision_pending
      and job.invoice_number is not null
      and (job.order_status not in ('shipped','partially_shipped','delivered') or exists (
        select from public.steadfast_bookings where order_id = job.order_id))
  ));
$$;

revoke all on function public.close_cancelled_sale_delivery(),
  public.confirm_sale_for_delivery(uuid,uuid,boolean), public.mark_delivery_packed(uuid,uuid),
  public.steadfast_parcel_details(uuid,uuid) from public, anon, authenticated;
grant execute on function public.confirm_sale_for_delivery(uuid,uuid,boolean),
  public.mark_delivery_packed(uuid,uuid), public.steadfast_parcel_details(uuid,uuid) to service_role;

-- Extend only the authorization branch of the private manual handoff writer.
-- Both sources retain the original release, uniqueness and timeline checks.
create or replace function public.record_manual_courier_update(
  actor_id uuid,
  order_key uuid,
  assignment_key uuid,
  requested_code text,
  requested_path text,
  requested_consignment text,
  requested_stage text,
  requested_location text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  actor public.profiles%rowtype;
  sale public.sales_orders%rowtype;
  current_delivery public.order_courier_deliveries%rowtype;
  previous_event public.order_courier_events%rowtype;
  event_location text := nullif(btrim(requested_location), '');
  recorded timestamptz;
begin
  select * into actor from public.profiles where id = actor_id and status = 'active' and archived_at is null;
  if actor.id is null or actor.role not in ('admin','employee') then
    raise exception using errcode = '42501', message = 'Courier update is not permitted.';
  end if;

  if actor.role = 'employee' then
    perform task.id from public.delivery_work job
      join public.work_scheduler_assignments task on task.id = job.assignment_id
      where job.order_id = order_key
        and task.id = assignment_key and task.effective_profile_id = actor.id
      for share of task;
    if not found then
      raise exception using errcode = '42501', message = 'Courier update is not permitted.';
    end if;
  end if;

  select * into sale from public.sales_orders where id = order_key for update;
  if exists (select from public.sale_delivery_jobs where order_id = order_key) then
    if not exists (
      select from public.delivery_work job
      where job.order_id = order_key and job.source = 'sales'
        and job.order_status not in ('draft','cancelled')
        and job.request_status = 'fully_released' and not job.invoice_revision_pending
        and job.invoice_number is not null
        and (actor.role = 'admin' or (job.assignment_id = assignment_key and job.effective_profile_id = actor.id
          and exists (select from public.sale_delivery_staff staff where staff.profile_id = actor.id
                      and staff.warehouse_id = job.fulfillment_warehouse_id)))
        and ((job.task_status = 'PENDING' and job.order_status not in ('shipped','partially_shipped','delivered'))
          or exists (select from public.order_courier_deliveries where order_id = sale.id))
    ) then raise exception using errcode = '42501', message = 'Released, assigned sale required.'; end if;
  elsif sale.id is null or sale.status in ('draft','cancelled') or sale.payment_status <> 'paid'
    or not exists (
      select 1 from public.eps_payment_attempts attempt
      join public.sale_payments payment on payment.id = attempt.sale_payment_id and payment.order_id = sale.id
      where attempt.order_id = sale.id and attempt.status = 'paid'
        and not attempt.test_mode and payment.status = 'received'
    )
  then raise exception using errcode = '22023', message = 'A verified, paid online order is required.'; end if;

  perform id from public.sales_stock_out_requests
    where sales_order_id = sale.id and status = 'fully_released' for share;
  if not found then
    raise exception using errcode = '22023', message = 'Complete Stock Out before recording a courier handoff.';
  end if;

  recorded := clock_timestamp();
  select * into current_delivery from public.order_courier_deliveries where order_id = sale.id;

  if requested_stage is null then
    if requested_code is null or requested_code !~ '^[A-Za-z0-9_-]{6,64}$'
      or requested_path is null or requested_path not in ('t','tl')
      or (requested_consignment is not null and requested_consignment !~ '^[0-9]{1,24}$')
    then raise exception using errcode = '22023', message = 'Enter a valid Steadfast tracking code or link.'; end if;
    if current_delivery.order_id is null then
      insert into public.order_courier_deliveries(order_id, tracking_code, tracking_path, consignment_id, handed_off_at, updated_at)
      values (sale.id, requested_code, requested_path, requested_consignment, recorded, recorded);
      insert into public.order_courier_events(order_id, stage, recorded_at, recorded_by)
      values (sale.id, 'handed_off', recorded, actor.id);
    elsif (current_delivery.tracking_code, current_delivery.tracking_path, current_delivery.consignment_id)
        is distinct from (requested_code, requested_path, requested_consignment) then
      update public.order_courier_deliveries set tracking_code = requested_code, tracking_path = requested_path,
        consignment_id = requested_consignment, updated_at = recorded where order_id = sale.id;
    end if;
    return;
  end if;

  if current_delivery.order_id is null
    or requested_stage not in ('in_transit','out_for_delivery','delivered','on_hold','returned')
    or char_length(event_location) > 120
  then raise exception using errcode = '22023', message = 'Save the handoff first and enter a valid courier update.'; end if;

  select * into previous_event from public.order_courier_events where order_id = sale.id order by id desc limit 1;
  if previous_event.stage = requested_stage and previous_event.location is not distinct from event_location then
    return;
  end if;
  if previous_event.stage in ('delivered','returned') then
    raise exception using errcode = '22023', message = 'This courier timeline is complete.';
  end if;

  insert into public.order_courier_events(order_id, stage, location, recorded_at, recorded_by)
  values (sale.id, requested_stage, event_location, recorded, actor.id);
end;
$$;

notify pgrst, 'reload schema';
commit;
