begin;

create table public.order_courier_deliveries (
  order_id uuid primary key references public.sales_orders(id) on delete restrict,
  tracking_code text not null check (tracking_code ~ '^[A-Za-z0-9_-]{6,64}$'),
  tracking_path text not null check (tracking_path in ('t', 'tl')),
  consignment_id text check (consignment_id ~ '^[0-9]{1,24}$'),
  handed_off_at timestamptz not null,
  updated_at timestamptz not null default now()
);

create unique index order_courier_tracking_code_unique
  on public.order_courier_deliveries (lower(tracking_code));
create unique index order_courier_consignment_unique
  on public.order_courier_deliveries (consignment_id) where consignment_id is not null;

create table public.order_courier_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.order_courier_deliveries(order_id) on delete restrict,
  stage text not null check (stage in ('handed_off','in_transit','out_for_delivery','delivered','on_hold','returned')),
  location text check (char_length(location) <= 120),
  recorded_at timestamptz not null default now(),
  recorded_by uuid not null references public.profiles(id) on delete restrict
);
create index order_courier_events_order_idx on public.order_courier_events(order_id, id desc);

alter table public.order_courier_deliveries enable row level security;
alter table public.order_courier_events enable row level security;
revoke all on public.order_courier_deliveries, public.order_courier_events from public, anon, authenticated;
grant select on public.order_courier_deliveries, public.order_courier_events to service_role;

create function public.record_order_courier_update(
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
    perform task.id from public.eps_paid_fulfilments job
      join public.work_scheduler_assignments task on task.id = job.assignment_id
      where job.order_id = order_key and job.status = 'assigned'
        and task.id = assignment_key and task.effective_profile_id = actor.id
      for share of task;
    if not found then
      raise exception using errcode = '42501', message = 'Courier update is not permitted.';
    end if;
  end if;

  select * into sale from public.sales_orders where id = order_key for update;
  if sale.id is null or sale.status in ('draft','cancelled') or sale.payment_status <> 'paid'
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

revoke all on function public.record_order_courier_update(uuid,uuid,uuid,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_order_courier_update(uuid,uuid,uuid,text,text,text,text,text) to service_role;

commit;
