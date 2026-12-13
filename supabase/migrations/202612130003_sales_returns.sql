begin;

insert into public.permissions(module_id,key,name,description,action,is_sensitive,sort_order)
select id,'sales.manage_returns','Manage Sales Returns','Receive invoiced products back and record authorized refunds.',
  'manage_returns',true,90 from public.app_modules where key='sales'
on conflict(key) do nothing;

insert into public.cashbook_descriptions(name,transaction_type)
values ('Sales Refund','expense') on conflict(lower(name),transaction_type) do nothing;

create table public.sales_returns (
  id uuid primary key,
  return_number text not null unique,
  order_id uuid not null references public.sales_orders(id) on delete restrict,
  invoice_id uuid not null references public.sale_documents(id) on delete restrict,
  reason text not null check (length(reason) between 3 and 500),
  credit_amount numeric(18,2) not null check (credit_amount >= 0),
  request_payload jsonb not null,
  received_by uuid not null references public.profiles(id) on delete restrict,
  received_at timestamptz not null default clock_timestamp()
);
create index sales_returns_order_idx on public.sales_returns(order_id,received_at desc);

create table public.sales_return_items (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.sales_returns(id) on delete restrict,
  order_item_id uuid not null references public.sales_order_items(id) on delete restrict,
  movement_id uuid not null unique references public.inventory_movements(id) on delete restrict,
  quantity numeric(18,4) not null check (quantity > 0),
  disposition text not null check (disposition in ('sellable','inspection')),
  credit_amount numeric(18,2) not null check (credit_amount >= 0),
  unique (return_id,order_item_id)
);
create index sales_return_items_order_item_idx on public.sales_return_items(order_item_id);

create table public.sales_return_serials (
  return_item_id uuid not null references public.sales_return_items(id) on delete restrict,
  allocation_id uuid primary key references public.order_serial_allocations(id) on delete restrict,
  serial_number_id uuid not null references public.serial_numbers(id) on delete restrict,
  serial_snapshot text not null
);

create table public.sales_return_refunds (
  id uuid primary key,
  return_id uuid not null references public.sales_returns(id) on delete restrict,
  cashbook_entry_id uuid not null unique references public.cashbook_entries(id) on delete restrict,
  amount numeric(18,2) not null check (amount > 0),
  channel text not null check (channel in ('cash','bank','mfs')),
  reference text,
  paid_by uuid not null references public.profiles(id) on delete restrict,
  paid_at timestamptz not null
);
create index sales_return_refunds_return_idx on public.sales_return_refunds(return_id);

alter table public.sales_returns enable row level security;
alter table public.sales_return_items enable row level security;
alter table public.sales_return_serials enable row level security;
alter table public.sales_return_refunds enable row level security;
revoke all on public.sales_returns, public.sales_return_items, public.sales_return_serials, public.sales_return_refunds
  from public, anon, authenticated;
grant select on public.sales_returns, public.sales_return_items, public.sales_return_serials, public.sales_return_refunds
  to service_role;

-- Merchandise credit follows the issued snapshot, including its discounts and taxes.
-- Delivery and service charges are outside this product return. Allocate the cents once.
create function public.sales_return_invoice_lines(invoice_key uuid)
returns table (order_item_id uuid, invoiced_quantity numeric, line_credit numeric)
language sql stable set search_path = '' as $$
  with numbered as (
    select line.id, line.quantity, greatest(line.line_total,0) as weight,
      greatest(0, round((d.snapshot->'order'->>'total_amount')::numeric
        - coalesce((d.snapshot->'order'->>'shipping_amount')::numeric,0)
        - coalesce((d.snapshot->'order'->>'service_amount')::numeric,0),2)) as merchandise
    from public.sale_documents d
    cross join lateral jsonb_to_recordset(d.snapshot->'items') as line(id uuid,quantity numeric,line_total numeric)
    where d.id=invoice_key and d.document_type='invoice' and line.quantity>0
  ), shares as (
    select *, sum(weight) over () as total_weight, sum(weight) over (order by id) as cumulative_weight
    from numbered
  )
  select id, quantity, coalesce(
    round(merchandise*cumulative_weight/nullif(total_weight,0),2)
      - round(merchandise*(cumulative_weight-weight)/nullif(total_weight,0),2),0
  )
  from shares;
$$;

create function public.sales_return_totals(sale_key uuid)
returns table (credited numeric, refunded numeric)
language sql stable set search_path = '' as $$
  select
    coalesce((select sum(r.credit_amount) from public.sales_returns r where r.order_id=sale_key),0),
    coalesce((select sum(f.amount) from public.sales_return_refunds f
      join public.sales_returns r on r.id=f.return_id where r.order_id=sale_key),0);
$$;

-- Keep the existing receivables columns and aging rules. Only the amount
-- outstanding changes for sales with a recorded return.
do $$
declare
  definition text := pg_get_viewdef('public.customer_receivables_detail_v'::regclass,true);
  original text := 'GREATEST(sale.total_amount - sale.paid_amount, 0::numeric) AS outstanding_amount';
begin
  if strpos(definition,original)=0 then
    raise exception 'Customer receivables outstanding expression changed';
  end if;
  execute 'create or replace view public.customer_receivables_detail_v as ' ||
    replace(definition, original, 'GREATEST(sale.total_amount - sale.paid_amount -
      (select credited - refunded from public.sales_return_totals(sale.id)), 0::numeric) AS outstanding_amount');
end $$;

create function public.guard_sale_payment_after_return()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  sale public.sales_orders%rowtype;
  totals record;
begin
  if new.status<>'received' then return new; end if;
  select * into sale from public.sales_orders where id=new.order_id for update;
  select * into totals from public.sales_return_totals(sale.id);
  if totals.credited>0 and new.amount>greatest(0,sale.total_amount-sale.paid_amount-totals.credited+totals.refunded) then
    raise exception 'Payment exceeds the Sale balance after Sales Returns';
  end if;
  return new;
end;
$$;

create trigger guard_sale_payment_after_return
before insert on public.sale_payments for each row execute function public.guard_sale_payment_after_return();

create function public.sales_return_available_lines(invoice_key uuid)
returns table (
  order_item_id uuid, product_name text, sku text, serial_required boolean,
  available_quantity numeric, invoiced_quantity numeric, line_credit numeric, serials jsonb
)
language sql stable security definer set search_path = '' as $$
  select i.id, i.product_name_snapshot, i.sku_snapshot, i.serial_tracking_required_snapshot,
    greatest(0, least(invoiced.invoiced_quantity, greatest(i.shipped_quantity,coalesce(stock.released_quantity,0)))
      - coalesce(regular.quantity,0) - coalesce(rma.quantity,0)),
    invoiced.invoiced_quantity, invoiced.line_credit,
    case when i.serial_tracking_required_snapshot then coalesce((
      select jsonb_agg(jsonb_build_object('id', serial.id, 'number', coalesce(serial.sen_serial,serial.manufacturer_serial))
        order by coalesce(serial.sen_serial,serial.manufacturer_serial),serial.id)
      from public.order_serial_allocations allocation
      join public.serial_numbers serial on serial.id=allocation.serial_number_id
      where allocation.order_item_id=i.id and allocation.status in ('warehouse_released','shipped','delivered')
        and serial.status in ('warehouse_released','shipped','delivered','sold')
        and serial.product_id=i.product_id and serial.variation_id is not distinct from i.variation_id
        and not exists (
          select 1 from public.shipment_serials ss
          join public.shipment_items si on si.id=ss.shipment_item_id
          join public.shipments shipment on shipment.id=si.shipment_id
          where ss.allocation_id=allocation.id and shipment.status not in ('delivered','cancelled')
        )
    ),'[]'::jsonb) else '[]'::jsonb end
  from public.sales_return_invoice_lines(invoice_key) invoiced
  join public.sale_documents doc on doc.id=invoice_key and doc.status='generated'
  join public.sales_order_items i on i.id=invoiced.order_item_id and i.order_id=doc.order_id
  left join public.sales_stock_out_requests req on req.sales_order_id=i.order_id
  left join public.sales_stock_out_request_items stock on stock.request_id=req.id and stock.sales_order_item_id=i.id
  left join lateral (select sum(quantity) as quantity from public.sales_return_items where order_item_id=i.id) regular on true
  left join lateral (
    select sum(receipt.quantity_received) as quantity from public.rma_return_receipts receipt
    join public.sales_stock_out_release_items released on released.id=receipt.stock_out_release_item_id
    where released.request_item_id=stock.id and receipt.status='confirmed'
  ) rma on true;
$$;

-- The existing RMA receipt already holds the Stock Out request lock. Use the
-- same lock for commercial returns and enforce the shared quantity cap.
create function public.guard_rma_against_sales_return()
returns trigger language plpgsql security definer set search_path = '' as $$
declare line_id uuid; commercial_qty numeric; rma_qty numeric; total_released numeric;
begin
  perform id from public.sales_stock_out_requests where id=new.stock_out_request_id for update;
  select item.sales_order_item_id into line_id
  from public.sales_stock_out_release_items released
  join public.sales_stock_out_request_items item on item.id=released.request_item_id
  where released.id=new.stock_out_release_item_id;
  select coalesce(sum(quantity),0) into commercial_qty from public.sales_return_items where order_item_id=line_id;
  if commercial_qty=0 then return new; end if;
  select greatest(line.shipped_quantity,item.released_quantity) into total_released
  from public.sales_order_items line
  join public.sales_stock_out_request_items item on item.sales_order_item_id=line.id
    and item.request_id=new.stock_out_request_id where line.id=line_id;
  select coalesce(sum(receipt.quantity_received),0) into rma_qty
  from public.rma_return_receipts receipt
  join public.sales_stock_out_release_items released on released.id=receipt.stock_out_release_item_id
  join public.sales_stock_out_request_items item on item.id=released.request_item_id
  where item.sales_order_item_id=line_id and receipt.status='confirmed';
  if commercial_qty+rma_qty+new.quantity_received>total_released then
    raise exception 'This product quantity was already received through Sales Return';
  end if;
  return new;
end;
$$;
create trigger guard_rma_against_sales_return before insert on public.rma_return_receipts
for each row execute function public.guard_rma_against_sales_return();

create function public.guard_rma_serial_against_sales_return()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.sales_return_serials commercial
    join public.sales_stock_out_release_serials original on original.allocation_id=commercial.allocation_id
    where original.id=new.original_release_serial_id
  ) then
    raise exception 'This SEN Serial was already received through Sales Return';
  end if;
  return new;
end;
$$;
create trigger guard_rma_serial_against_sales_return before insert on public.rma_return_receipt_serials
for each row execute function public.guard_rma_serial_against_sales_return();

create function public.receive_sales_return(
  actor_key uuid, sale_key uuid, invoice_key uuid, operation_key uuid, return_reason text, requested_lines jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor public.profiles%rowtype; sale public.sales_orders%rowtype; previous public.sales_returns%rowtype;
  line public.sales_order_items%rowtype; balance public.inventory_balances%rowtype;
  choice record; eligible record; item_key uuid; movement_key uuid; assigned record;
  value_total numeric := 0; value_line numeric; prior_quantity numeric; serial_count integer; valid_count integer;
  serial_state text; normalized_reason text:=btrim(coalesce(return_reason,''));
  number_snapshot text:='SEN-RET-' || to_char(clock_timestamp(),'YYYYMMDD') || '-' || public.secure_random_digits(6);
begin
  perform public.assert_actor_permission(actor_key,'sales.manage_returns');
  select * into actor from public.profiles where id=actor_key and archived_at is null;
  if actor.id is null or operation_key is null or length(normalized_reason) not between 3 and 500
    or jsonb_typeof(requested_lines) is distinct from 'array' then raise exception 'Invalid Sales Return details'; end if;
  if jsonb_array_length(requested_lines) not between 1 and 500 then raise exception 'Select returned products'; end if;
  perform pg_advisory_xact_lock(hashtextextended('sales-return:' || operation_key,0));
  select * into previous from public.sales_returns where id=operation_key;
  if found then
    if previous.order_id=sale_key and previous.invoice_id=invoice_key and previous.received_by=actor_key
      and previous.reason=normalized_reason and previous.request_payload=requested_lines then return previous.id; end if;
    raise exception 'This Sales Return operation has different details';
  end if;

  select * into sale from public.sales_orders where id=sale_key for update;
  if not found or sale.status in ('draft','cancelled') then raise exception 'A confirmed Sale is required'; end if;
  perform id from public.sale_documents where id=invoice_key and order_id=sale_key
    and document_type='invoice' and status='generated' for update;
  if not found then raise exception 'Select the current Sales Invoice'; end if;
  perform id from public.sales_stock_out_requests where sales_order_id=sale_key for update;
  if (select count(distinct entry->>'order_item_id') from jsonb_array_elements(requested_lines) entry)
    <>jsonb_array_length(requested_lines) then raise exception 'Select each product line once'; end if;

  insert into public.sales_returns(id,return_number,order_id,invoice_id,reason,credit_amount,request_payload,received_by)
  values(operation_key,number_snapshot,sale_key,invoice_key,normalized_reason,0,requested_lines,actor_key);

  for choice in select * from jsonb_to_recordset(requested_lines)
    as x(order_item_id uuid,quantity numeric,disposition text,serial_ids uuid[]) order by order_item_id
  loop
    select * into line from public.sales_order_items where id=choice.order_item_id and order_id=sale_key for update;
    select * into eligible from public.sales_return_available_lines(invoice_key) candidate
    where candidate.order_item_id=choice.order_item_id;
    if line.id is null or eligible.order_item_id is null or choice.quantity is null
      or choice.quantity<=0 or choice.quantity<>round(choice.quantity,4) or choice.quantity>eligible.available_quantity
      or choice.disposition is null or choice.disposition not in ('sellable','inspection')
    then raise exception 'Return quantity exceeds eligible invoiced and released stock'; end if;
    if actor.role<>'admin' and not exists (
      select 1 from public.profile_warehouse_assignments where profile_id=actor_key
        and warehouse_id=line.fulfillment_warehouse_id and is_active and ended_at is null
    ) then raise exception 'Warehouse access is required for this return'; end if;
    if not exists(select 1 from public.warehouses where id=line.fulfillment_warehouse_id and is_active)
    then raise exception 'The original warehouse is inactive'; end if;
    serial_count:=coalesce(cardinality(choice.serial_ids),0);
    if line.serial_tracking_required_snapshot then
      select count(*) into valid_count
      from jsonb_array_elements(eligible.serials) accepted
      where (accepted->>'id')::uuid=any(choice.serial_ids);
      if serial_count<>choice.quantity or valid_count<>serial_count then
        raise exception 'Select one eligible original serial for each returned unit'; end if;
    elsif serial_count<>0 then raise exception 'This product line does not use serials'; end if;

    select coalesce(sum(quantity),0) into prior_quantity from public.sales_return_items where order_item_id=line.id;
    value_line:=round(eligible.line_credit*(prior_quantity+choice.quantity)/eligible.invoiced_quantity,2)
      - round(eligible.line_credit*prior_quantity/eligible.invoiced_quantity,2);
    value_total:=value_total+value_line;
    select * into balance from public.inventory_balances where warehouse_id=line.fulfillment_warehouse_id
      and product_id=line.product_id and variation_id is not distinct from line.variation_id and location_id is null for update;
    if not found then raise exception 'Original warehouse stock balance unavailable'; end if;

    movement_key:=gen_random_uuid();
    insert into public.inventory_movements(id,reference,movement_type,status,destination_warehouse_id,notes,initiated_by,confirmed_at)
    values(movement_key,number_snapshot||'-'||left(movement_key::text,12),'customer_return','confirmed',
      line.fulfillment_warehouse_id,normalized_reason,actor_key,clock_timestamp());
    update public.inventory_balances set on_hand=on_hand+choice.quantity,
      unavailable=unavailable+case when choice.disposition='inspection' then choice.quantity else 0 end,updated_at=now()
    where id=balance.id;
    insert into public.inventory_movement_items(movement_id,product_id,variation_id,warehouse_id,quantity_delta,balance_after)
    values(movement_key,line.product_id,line.variation_id,line.fulfillment_warehouse_id,choice.quantity,balance.on_hand+choice.quantity);
    insert into public.sales_return_items(return_id,order_item_id,movement_id,quantity,disposition,credit_amount)
    values(operation_key,line.id,movement_key,choice.quantity,choice.disposition,value_line) returning id into item_key;

    serial_state:=case choice.disposition when 'sellable' then 'available' else 'quarantined' end;
    for assigned in
      select allocation.id, serial.id as serial_id, serial.status, serial.warehouse_id,
        coalesce(serial.sen_serial,serial.manufacturer_serial) as serial_label
      from public.order_serial_allocations allocation
      join public.serial_numbers serial on serial.id=allocation.serial_number_id
      where allocation.order_item_id=line.id and serial.id=any(choice.serial_ids)
        and allocation.status in ('warehouse_released','shipped','delivered')
        and serial.status in ('warehouse_released','shipped','delivered','sold')
      order by serial.id for update of allocation,serial
    loop
      insert into public.sales_return_serials values(item_key,assigned.id,assigned.serial_id,assigned.serial_label);
      update public.order_serial_allocations set status='returned',released_by=actor_key,released_at=now(),
        release_reason=number_snapshot where id=assigned.id;
      update public.serial_numbers set status=serial_state,warehouse_id=line.fulfillment_warehouse_id,location_id=null,
        condition=case when serial_state='available' then 'good' else 'quarantined' end,
        last_movement_id=movement_key,updated_at=now() where id=assigned.serial_id;
      insert into public.serial_number_history(serial_number_id,event_type,previous_status,new_status,
        previous_warehouse_id,new_warehouse_id,movement_id,reason,actor_id)
      values(assigned.serial_id,'customer_return',assigned.status,serial_state,assigned.warehouse_id,
        line.fulfillment_warehouse_id,movement_key,number_snapshot,actor_key);
    end loop;
    if (select count(*) from public.sales_return_serials where return_item_id=item_key)<>serial_count
    then raise exception 'Selected serials changed before the return was saved'; end if;
  end loop;
  if value_total+(select credited from public.sales_return_totals(sale_key))>sale.total_amount
  then raise exception 'Return credit exceeds the confirmed Sale total'; end if;
  update public.sales_returns set credit_amount=value_total where id=operation_key;
  insert into public.audit_logs(actor_id,actor_role,target_profile_id,action,module,entity_type,entity_id,description,new_values)
  values(actor_key,actor.role,sale.customer_profile_id,'sales.return_received','sales','sales_return',operation_key::text,
    'Received invoiced products into stock.',jsonb_build_object('credit_amount',value_total,'invoice_id',invoice_key));
  return operation_key;
end;
$$;

create function public.record_sales_return_refund(
  actor_key uuid, return_key uuid, operation_key uuid, paid_amount numeric, paid_channel text, paid_reference text, paid_date date
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  returned public.sales_returns%rowtype; sale public.sales_orders%rowtype; previous public.sales_return_refunds%rowtype;
  day_row public.cashbook_days%rowtype; totals record; actor_role public.account_role;
  cash_account uuid; revenue_account uuid; description_key uuid;
  opening numeric; cash_spent numeric; cap numeric; time_paid timestamptz;
  journal_key uuid:=gen_random_uuid(); cashbook_key uuid:=gen_random_uuid();
  channel text:=lower(btrim(coalesce(paid_channel,''))); ref text:=nullif(btrim(coalesce(paid_reference,'')),'');
begin
  perform public.assert_actor_permission(actor_key,'sales.manage_returns');
  perform public.assert_actor_permission(actor_key,'accounting.create_entry');
  select role into actor_role from public.profiles where id=actor_key and archived_at is null;
  if not found then raise exception 'An active refund payer is required'; end if;
  if operation_key is null or paid_date is null or paid_date>(now() at time zone 'Asia/Dhaka')::date
    or paid_amount is null or paid_amount<=0 or paid_amount<>round(paid_amount,2)
    or channel not in ('cash','bank','mfs') or length(ref)>150 or (channel<>'cash' and ref is null)
  then raise exception 'Enter the refund amount, channel, business date and payment reference'; end if;
  perform pg_advisory_xact_lock(hashtextextended('sales-refund:' || operation_key,0));
  select * into previous from public.sales_return_refunds where id=operation_key;
  if found then
    if previous.return_id=return_key and previous.paid_by=actor_key and previous.amount=paid_amount
      and previous.channel=channel and previous.reference is not distinct from ref
      and (previous.paid_at at time zone 'Asia/Dhaka')::date=paid_date then return previous.id; end if;
    raise exception 'This refund operation has different details';
  end if;
  select * into returned from public.sales_returns where id=return_key;
  if not found then raise exception 'Sales Return not found'; end if;
  select * into sale from public.sales_orders where id=returned.order_id for update;
  if sale.currency<>'BDT' then raise exception 'The personal Quick Cashbook supports BDT refunds'; end if;
  if paid_date<(returned.received_at at time zone 'Asia/Dhaka')::date then raise exception 'Refund date cannot precede receipt of the return'; end if;
  select * into totals from public.sales_return_totals(sale.id);
  select coalesce(sum(f.amount),0) into cash_spent from public.sales_return_refunds f where f.return_id=return_key;
  cap:=greatest(0,least(returned.credit_amount-cash_spent,
    sale.paid_amount-totals.refunded-greatest(sale.total_amount-totals.credited,0)));
  if paid_amount>cap then raise exception 'Refund exceeds the amount available after applying the return to the Sale balance'; end if;

  perform public.lock_cashbook_timeline(actor_key);
  perform public.assert_cashbook_predecessor_closed(actor_key,paid_date);
  select * into day_row from public.cashbook_days where cashbook_scope='PERSONAL'
    and cashbook_owner_id=actor_key and business_date=paid_date for update;
  if not found then
    opening:=public.cashbook_opening_balance_for(actor_key,paid_date);
    if opening is null then raise exception 'Initialize this personal Quick Cashbook before recording a refund'; end if;
    insert into public.cashbook_days(cashbook_scope,cashbook_owner_id,business_date,opening_balance,updated_by)
    values('PERSONAL',actor_key,paid_date,opening,actor_key) returning * into day_row;
  end if;
  if day_row.is_closed then raise exception 'The personal Quick Cashbook date is already closed'; end if;
  select id into cash_account from public.accounting_accounts where code=case channel when 'cash' then '1010'
    when 'bank' then '1020' else '1030' end and currency='BDT' and is_active;
  select id into revenue_account from public.accounting_accounts where code='4000' and currency='BDT' and is_active;
  select id into description_key from public.cashbook_descriptions
  where lower(name)='sales refund' and transaction_type='expense' and is_active;
  if cash_account is null or revenue_account is null or description_key is null
  then raise exception 'Sales Refund accounts or the Cashbook description are unavailable'; end if;
  time_paid:=case when paid_date=(now() at time zone 'Asia/Dhaka')::date then clock_timestamp()
    else (paid_date::timestamp+time '12:00') at time zone 'Asia/Dhaka' end;
  insert into public.journal_entries(id,entry_number,entry_date,description,reference_type,reference_id,status,
    currency,created_by,posted_by,posted_at)
  values(journal_key,public.next_journal_entry_number(),paid_date,'Sales refund '||returned.return_number,
    'adjustment',operation_key,'posted','BDT',actor_key,actor_key,clock_timestamp());
  insert into public.journal_lines(journal_entry_id,account_id,description,debit,credit)
  values(journal_key,revenue_account,returned.return_number,paid_amount,0),
    (journal_key,cash_account,returned.return_number,0,paid_amount);
  insert into public.cashbook_entries(id,cashbook_day_id,cashbook_scope,cashbook_owner_id,description_id,
    transaction_type,amount,payment_method,transaction_at,business_date,journal_entry_id,created_by,remark)
  values(cashbook_key,day_row.cashbook_day_id,'PERSONAL',actor_key,description_key,'expense',paid_amount,
    channel,time_paid,paid_date,journal_key,actor_key,left(concat_ws(' · ',returned.return_number,sale.order_number,ref),240));
  insert into public.sales_return_refunds values(operation_key,return_key,cashbook_key,paid_amount,channel,ref,actor_key,time_paid);
  insert into public.audit_logs(actor_id,actor_role,target_profile_id,action,module,entity_type,entity_id,description,new_values)
  values(actor_key,actor_role,sale.customer_profile_id,'sales.return_refund_recorded','accounting','sales_return_refund',
    operation_key::text,'Recorded a paid refund in the payer’s personal Quick Cashbook.',
    jsonb_build_object('return_id',return_key,'cashbook_entry_id',cashbook_key,'journal_entry_id',journal_key,'amount',paid_amount));
  return operation_key;
end;
$$;

revoke all on function public.sales_return_invoice_lines(uuid), public.sales_return_totals(uuid),
  public.sales_return_available_lines(uuid), public.guard_rma_against_sales_return(), public.guard_rma_serial_against_sales_return(),
  public.guard_sale_payment_after_return(),
  public.receive_sales_return(uuid,uuid,uuid,uuid,text,jsonb),
  public.record_sales_return_refund(uuid,uuid,uuid,numeric,text,text,date) from public, anon, authenticated;
grant execute on function public.sales_return_totals(uuid), public.sales_return_available_lines(uuid),
  public.receive_sales_return(uuid,uuid,uuid,uuid,text,jsonb),
  public.record_sales_return_refund(uuid,uuid,uuid,numeric,text,text,date) to service_role;

commit;
