begin;

create table public.eps_paid_fulfilments (
  order_id uuid primary key references public.sales_orders(id) on delete restrict,
  attempt_id uuid not null unique references public.eps_payment_attempts(id) on delete restrict,
  paid_at timestamptz not null,
  status text not null default 'waiting' check (status in ('waiting', 'assigned', 'stopped')),
  next_attempt_at timestamptz not null default now(),
  last_error text,
  stock_out_request_id uuid unique references public.sales_stock_out_requests(id) on delete restrict,
  assignment_id uuid unique references public.work_scheduler_assignments(id) on delete restrict,
  challan_id uuid references public.sale_documents(id) on delete restrict,
  check (status <> 'assigned' or (stock_out_request_id is not null and assignment_id is not null and challan_id is not null))
);
create index eps_paid_fulfilments_fifo_idx on public.eps_paid_fulfilments(paid_at, order_id) where status = 'waiting';
alter table public.eps_paid_fulfilments enable row level security;
revoke all on public.eps_paid_fulfilments from public, anon, authenticated;
grant select, insert, update on public.eps_paid_fulfilments to service_role;

create function public.enqueue_eps_paid_fulfilment()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.eps_paid_fulfilments(order_id, attempt_id, paid_at)
  values (new.order_id, new.id, coalesce(new.verified_at, clock_timestamp()))
  on conflict (order_id) do nothing;
  return new;
end;
$$;

create trigger enqueue_eps_paid_fulfilment
after update of status on public.eps_payment_attempts
for each row when (new.status = 'paid' and old.status is distinct from new.status
  and not new.test_mode and new.sale_payment_id is not null)
execute function public.enqueue_eps_paid_fulfilment();

-- Use the paid order's original invoice and existing checkout reservations.
-- The existing warehouse release function is still the only physical stock decrement.
create function public.prepare_eps_delivery(order_key uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  job public.eps_paid_fulfilments%rowtype;
  sale public.sales_orders%rowtype;
  invoice public.sale_documents%rowtype;
  stock_request public.sales_stock_out_requests%rowtype;
  receiver uuid;
  employee uuid;
  revision_id uuid := gen_random_uuid();
  stock_request_key uuid := gen_random_uuid();
  work_id uuid := gen_random_uuid();
  schedule_id uuid := gen_random_uuid();
  task_id uuid := gen_random_uuid();
  delivery_document uuid;
  due_date date;
  item_total numeric;
  recipient text;
  phone text;
  address text;
  shipping jsonb;
begin
  select * into job from public.eps_paid_fulfilments where order_id = order_key for update;
  if job.status is distinct from 'waiting' then return 'stopped'; end if;
  select * into sale from public.sales_orders where id = order_key for update;
  if sale.status in ('cancelled','delivered','shipped') or sale.payment_status <> 'paid' then
    return 'stopped';
  end if;
  select payment.received_by into receiver
  from public.eps_payment_attempts attempt
  join public.sale_payments payment on payment.id = attempt.sale_payment_id and payment.order_id = sale.id
  join public.profiles actor on actor.id = payment.received_by and actor.role = 'admin'
    and actor.status = 'active' and actor.archived_at is null
  where attempt.id = job.attempt_id and attempt.order_id = sale.id and attempt.status = 'paid'
    and not attempt.test_mode and payment.status = 'received';
  if receiver is null then return 'payment_record_unavailable'; end if;

  select p.id into employee
  from public.profile_warehouse_assignments membership
  join public.warehouses warehouse on warehouse.id = membership.warehouse_id and warehouse.is_active
  join public.profiles p on p.id = membership.profile_id and p.role = 'employee'
    and p.status = 'active' and p.archived_at is null
  where membership.warehouse_id = sale.fulfillment_warehouse_id and membership.is_active
    and membership.ended_at is null
    and exists (
      select 1 from public.employee_portal_permissions_for_profile(p.id)
      where permission_key = 'inventory.release_sales_stock'
    )
  order by membership.is_primary desc, (
    select max(previous.paid_at) from public.eps_paid_fulfilments previous
    join public.work_scheduler_assignments work on work.id = previous.assignment_id
    where work.scheduled_profile_id = p.id
  ) asc nulls first, p.id
  limit 1;
  if employee is null then return 'no_eligible_warehouse_employee'; end if;

  select * into stock_request from public.sales_stock_out_requests where sales_order_id = sale.id for update;
  if stock_request.id is not null then
    if stock_request.status in ('cancelled','fully_released') then return 'stopped'; end if;
    if stock_request.invoice_revision_pending or stock_request.warehouse_id <> sale.fulfillment_warehouse_id then
      return 'stock_out_requires_review';
    end if;
    stock_request_key := stock_request.id;
  else
    select * into invoice from public.sale_documents
    where order_id = sale.id and document_type = 'invoice' and status = 'generated'
    order by revision_number desc limit 1;
    if invoice.id is null then return 'invoice_unavailable'; end if;

    perform id from public.sales_order_items where order_id = sale.id order by id for update;
    select sum(quantity) into item_total from public.sales_order_items where order_id = sale.id;
    if item_total is null or item_total <= 0 or exists (
      select 1 from public.sales_order_items line where line.order_id = sale.id and (
        line.fulfillment_warehouse_id is distinct from sale.fulfillment_warehouse_id
        or line.shipped_quantity > 0 or line.delivered_quantity > 0
        or (select count(*) from public.inventory_reservations reservation
            where reservation.order_item_id = line.id and reservation.status = 'active') <> 1
        or not exists (
          select 1 from public.inventory_reservations reservation
          where reservation.order_item_id = line.id and reservation.status = 'active'
            and reservation.order_id = sale.id and reservation.warehouse_id = line.fulfillment_warehouse_id
            and reservation.product_id = line.product_id
            and reservation.variation_id is not distinct from line.variation_id
            and reservation.quantity = line.quantity
        )
      )
    ) then return 'stock_reservation_requires_review'; end if;

    insert into public.sales_stock_out_requests(
      id, request_number, sales_order_id, current_invoice_document_id, warehouse_id,
      customer_profile_id, current_revision_number, required_quantity, created_by
    ) values (
      stock_request_key, 'STO-' || to_char(clock_timestamp(), 'YYYYMMDD') || '-' || public.secure_random_digits(6),
      sale.id, invoice.id, sale.fulfillment_warehouse_id, sale.customer_profile_id,
      invoice.revision_number, item_total, receiver
    );
    insert into public.sales_stock_out_request_revisions(
      id, request_id, sale_document_id, revision_number, operation_id,
      invoice_number_snapshot, invoice_snapshot, required_quantity, released_quantity_at_revision, created_by
    ) values (
      revision_id, stock_request_key, invoice.id, invoice.revision_number, job.attempt_id,
      invoice.document_number, invoice.snapshot, item_total, 0, receiver
    );
    insert into public.sales_stock_out_request_items(
      request_id, sales_order_item_id, line_key, product_id, variation_id, warehouse_id,
      product_name_snapshot, sku_snapshot, serial_tracking_required, required_quantity,
      packed_quantity_snapshot, latest_revision_number
    )
    select stock_request_key, line.id, line.id::text, line.product_id, line.variation_id, line.fulfillment_warehouse_id,
      line.product_name_snapshot, line.sku_snapshot, line.serial_tracking_required_snapshot, line.quantity,
      line.packed_quantity, invoice.revision_number
    from public.sales_order_items line where line.order_id = sale.id;

    insert into public.sales_stock_out_request_revision_items(
      revision_id, request_item_id, sales_order_item_id, product_id, variation_id, warehouse_id,
      required_quantity, released_quantity, preassigned_serial_ids
    )
    select revision_id, item.id, item.sales_order_item_id, item.product_id, item.variation_id, item.warehouse_id,
      item.required_quantity, 0, array(
        select allocation.serial_number_id from public.order_serial_allocations allocation
        where allocation.order_item_id = item.sales_order_item_id and allocation.status in ('active','packed')
        order by allocation.allocated_at, allocation.id
      )
    from public.sales_stock_out_request_items item where item.request_id = stock_request_key;
  end if;

  select id into delivery_document from public.sale_documents
  where order_id = sale.id and document_type = 'delivery_challan' and status = 'generated'
  order by revision_number desc limit 1;
  if delivery_document is null then
    delivery_document := public.generate_sale_document(receiver, sale.id, 'delivery_challan');
  end if;

  due_date := (job.paid_at at time zone 'Asia/Dhaka')::date;
  shipping := sale.shipping_address_snapshot;
  select coalesce(nullif(btrim(shipping->>'recipient_name'), ''), nullif(btrim(p.full_name), ''), 'Customer'),
    coalesce(nullif(btrim(shipping->>'phone'), ''), nullif(btrim(p.phone), ''))
  into recipient, phone
  from public.profiles p where p.id = sale.customer_profile_id;
  address := nullif(concat_ws(', ',
    nullif(btrim(shipping->>'address_line_1'), ''), nullif(btrim(shipping->>'address_line_2'), ''),
    nullif(btrim(shipping->>'area'), ''), nullif(btrim(shipping->>'city'), ''),
    nullif(btrim(shipping->>'region'), ''), nullif(btrim(shipping->>'postal_code'), ''),
    nullif(btrim(shipping->>'country_code'), '')
  ), '');

  insert into public.work_scheduler_items(
    id, title, description, work_type, customer_label, reference_label, delivery_for, customer_id,
    customer_name_snapshot, customer_phone_snapshot, customer_address_snapshot, created_by
  ) values (
    work_id, left('Deliver ' || sale.order_number, 160),
    'EPS payment confirmed. Call the recipient, release the products through Stock Out, and take the delivery challan with the order.',
    'PRODUCT_DELIVERY', left(recipient,200), left(sale.order_number,200), 'CUSTOMER', sale.customer_profile_id,
    recipient, phone, address, receiver
  );
  insert into public.work_scheduler_schedules(id, work_item_id, schedule_type, start_date, end_date, created_by)
  values (schedule_id, work_id, 'ONE_TIME', due_date, due_date, receiver);
  insert into public.work_scheduler_rotation_members(schedule_id, profile_id, position)
  values (schedule_id, employee, 1);
  insert into public.work_scheduler_assignments(
    id, work_item_id, schedule_id, occurrence_date, scheduled_profile_id, effective_profile_id, created_at
  ) values (task_id, work_id, schedule_id, due_date, employee, employee, job.paid_at);

  update public.eps_paid_fulfilments set status = 'assigned', stock_out_request_id = stock_request_key,
    assignment_id = task_id, challan_id = delivery_document, last_error = null
  where order_id = sale.id;
  return 'assigned';
end;
$$;

create function public.process_eps_paid_fulfilments()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  job record;
  outcome text;
  assigned_count integer := 0;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('sen.eps_paid_fulfilments', 0)) then return 0; end if;
  for job in
    select order_id from public.eps_paid_fulfilments
    where status = 'waiting' and next_attempt_at <= clock_timestamp()
    order by paid_at, order_id limit 10 for update skip locked
  loop
    begin
      outcome := public.prepare_eps_delivery(job.order_id);
    exception when others then
      -- A Stock Out, document, or task failure rolls back only this fulfilment.
      outcome := 'database_' || sqlstate;
    end;
    if outcome = 'assigned' then
      assigned_count := assigned_count + 1;
    else
      update public.eps_paid_fulfilments set status = case when outcome = 'stopped' then 'stopped' else 'waiting' end,
        last_error = outcome, next_attempt_at = clock_timestamp() + interval '1 minute'
      where order_id = job.order_id;
    end if;
  end loop;
  return assigned_count;
end;
$$;

revoke all on function public.enqueue_eps_paid_fulfilment() from public, anon, authenticated, service_role;
revoke all on function public.prepare_eps_delivery(uuid) from public, anon, authenticated, service_role;
revoke all on function public.process_eps_paid_fulfilments() from public, anon, authenticated;
grant execute on function public.process_eps_paid_fulfilments() to service_role;

commit;
