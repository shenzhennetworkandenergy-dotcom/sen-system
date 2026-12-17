begin;

create table public.steadfast_delivery_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.order_courier_deliveries(order_id) on delete cascade,
  consignment_id text not null,
  kind text not null check (kind in ('delivery_status','tracking_update')),
  provider_status text not null default '',
  message text not null default '',
  occurred_at timestamptz not null,
  unique (order_id, consignment_id, kind, occurred_at, provider_status, message)
);
create index steadfast_delivery_events_timeline
  on public.steadfast_delivery_events (order_id, occurred_at desc, id desc);
alter table public.steadfast_delivery_events enable row level security;
revoke all on public.steadfast_delivery_events from public, anon, authenticated;
grant select on public.steadfast_delivery_events to service_role;

-- Resolve the courier's merchant reference against the SEN order number, scoped to
-- published handoffs. Match both identifiers when a consignment ID is already known.
create function public.record_steadfast_delivery_event(
  merchant_invoice text,
  carrier_consignment text,
  event_kind text,
  event_status text,
  event_message text,
  event_time timestamptz
) returns void language plpgsql security definer set search_path = '' as $$
declare
  delivery public.order_courier_deliveries%rowtype;
begin
  if carrier_consignment is null or carrier_consignment !~ '^[1-9][0-9]{0,23}$'
    or merchant_invoice is null or length(merchant_invoice) not between 1 and 100
    or event_kind is null or event_kind not in ('delivery_status','tracking_update')
    or event_time is null then
    raise exception using errcode = '22023', message = 'Invalid courier update.';
  end if;
  select courier.* into delivery
    from public.sales_orders as sale
    join public.order_courier_deliveries as courier on courier.order_id = sale.id
    where sale.order_number = merchant_invoice and sale.status <> 'cancelled'
    for update of courier;
  if not found or (delivery.consignment_id is not null and delivery.consignment_id <> carrier_consignment)
    or exists (select 1 from public.order_courier_deliveries
      where consignment_id = carrier_consignment and order_id <> delivery.order_id) then
    return;
  end if;

  if delivery.consignment_id is null then
    begin
      update public.order_courier_deliveries set consignment_id = carrier_consignment
        where order_id = delivery.order_id;
    exception when unique_violation then return;
    end;
  end if;

  insert into public.steadfast_delivery_events
    (order_id, consignment_id, kind, provider_status, message, occurred_at)
  values (delivery.order_id, carrier_consignment, event_kind, left(coalesce(event_status,''), 64),
    left(coalesce(event_message,''), 320), event_time)
  on conflict do nothing;
end;
$$;

revoke all on function public.record_steadfast_delivery_event(text,text,text,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.record_steadfast_delivery_event(text,text,text,text,text,timestamptz) to service_role;

alter table public.eps_paid_fulfilments add column courier_packed_at timestamptz;

create function public.mark_eps_courier_packed(actor_id uuid, assignment_key uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  sale_id uuid;
begin
  select job.order_id into sale_id
    from public.eps_paid_fulfilments job
    join public.work_scheduler_assignments task on task.id = job.assignment_id
    join public.profiles staff on staff.id = task.effective_profile_id
    join public.sales_orders sale on sale.id = job.order_id
    join public.sales_stock_out_requests stock on stock.id = job.stock_out_request_id
    where task.id = assignment_key and staff.id = actor_id
      and staff.role = 'employee' and staff.status = 'active' and staff.archived_at is null
      and job.status = 'assigned' and sale.status not in ('draft','cancelled','delivered')
      and sale.payment_status = 'paid' and stock.status <> 'cancelled'
    for share of task;
  if sale_id is null then
    raise exception using errcode = '42501', message = 'Packing update is not permitted.';
  end if;

  update public.eps_paid_fulfilments
    set courier_packed_at = clock_timestamp()
    where order_id = sale_id and courier_packed_at is null;
  return sale_id;
end;
$$;

revoke all on function public.mark_eps_courier_packed(uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_eps_courier_packed(uuid,uuid) to service_role;

commit;
