begin;

-- Freeze the seller at checkout. Neither a category change after payment nor a
-- mixed SEN cart can grant a brand editor access to another business's sale.
create table public.attara_checkouts (
  order_id uuid primary key references public.sales_orders(id) on delete cascade,
  customer_id uuid not null,
  items jsonb not null
);
create table public.attara_receipts (
  order_id uuid primary key references public.attara_checkouts(order_id),
  attempt_id uuid not null unique references public.eps_payment_attempts(id),
  payment_id uuid not null unique references public.sale_payments(id),
  paid_at timestamptz not null,
  gross numeric(18,2) not null check (gross > 0),
  fee numeric(18,2) not null check (fee = round(gross * 0.0398, 2)),
  net numeric(18,2) generated always as (gross - fee) stored,
  seller jsonb not null,
  legacy boolean not null default false
);
create table public.attara_withdrawals (
  id uuid primary key default gen_random_uuid(),
  request_no bigint generated always as identity unique,
  order_id uuid not null references public.attara_receipts(order_id),
  amount numeric(18,2) not null check (amount > 0),
  requested_by uuid not null,
  requested_at timestamptz not null default clock_timestamp(),
  state text not null default 'pending' check (state in ('pending','approved','rejected','paid')),
  approved_at timestamptz, approved_by uuid,
  closed_at timestamptz, closed_by uuid, note text,
  check ((state in ('paid','rejected')) = (closed_at is not null and closed_by is not null and nullif(btrim(note),'') is not null)),
  check (state not in ('approved','paid') or (approved_by is not null and approved_at is not null))
);
create unique index attara_one_withdrawal on public.attara_withdrawals(order_id) where state <> 'rejected';
create index attara_history on public.attara_withdrawals(order_id, request_no desc);
create index attara_paid_at on public.attara_receipts(paid_at desc);
alter table public.attara_checkouts enable row level security;
alter table public.attara_receipts enable row level security;
alter table public.attara_withdrawals enable row level security;
revoke all on public.attara_checkouts, public.attara_receipts, public.attara_withdrawals from public,anon,authenticated,service_role;
grant select on public.attara_receipts, public.attara_withdrawals to service_role;

create function public.attara_checkout_items(sale_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select case when bool_and(public.is_attara_fragrance(p.brand_id,p.business_category_id))
    then jsonb_object_agg(i.id, jsonb_build_array(i.product_id,i.variation_id,i.quantity,i.line_total)) end
  from public.sales_order_items i left join public.products p on p.id=i.product_id
  where i.order_id=sale_id;
$$;

create function public.attara_capture_checkout() returns trigger
language plpgsql security definer set search_path='' as $$
declare lines jsonb := public.attara_checkout_items(new.order_id);
begin
  if lines is not null then
    insert into public.attara_checkouts(order_id, customer_id, items)
    select id, customer_profile_id, lines from public.sales_orders
    where id=new.order_id and customer_profile_id=new.profile_id and sales_source='website' and coalesce(service_amount,0)=0;
  end if;
  return new;
end $$;
create trigger attara_capture_checkout after insert on public.eps_checkout_requests
  for each row execute function public.attara_capture_checkout();

-- Include existing web orders. Previously posted income stays in the original
-- accounts and is never available for a second settlement.
insert into public.attara_checkouts(order_id,customer_id,items)
select o.id,o.customer_profile_id,lines.items from public.eps_checkout_requests x
join public.sales_orders o on o.id=x.order_id and o.customer_profile_id=x.profile_id
cross join lateral (select public.attara_checkout_items(o.id) as items) lines
where o.sales_source='website' and coalesce(o.service_amount,0)=0 and lines.items is not null;

create function public.attara_seller() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare contact jsonb; title_text text;
begin
  select title into title_text from public.attara_pages where page_key='company';
  begin
    select body::jsonb->'fields' into contact from public.attara_pages where page_key='contact';
  exception when invalid_text_representation then contact:=null;
  end;
  return jsonb_build_object('company',coalesce(nullif(title_text,''),'Al Attara Fragrance and Perfume'),
    'address',coalesce(contact->>'address','Agargaon Taltola, Dhaka 1207'),
    'phone',coalesce(contact->>'phone','+880 1521-558913'),
    'whatsapp',coalesce(contact->>'whatsapp','+880 1521-558913'),
    'email',coalesce(contact->>'email','sajidshofiq1999@gmail.com'));
end $$;

insert into public.attara_receipts(order_id,attempt_id,payment_id,paid_at,gross,fee,seller,legacy)
select x.order_id,a.id,p.id,a.verified_at,a.amount,round(a.amount*0.0398,2),public.attara_seller(),true
from public.attara_checkouts x join public.eps_payment_attempts a on a.order_id=x.order_id and a.profile_id=x.customer_id
join public.sale_payments p on p.id=a.sale_payment_id and p.order_id=x.order_id and p.status='received'
join public.sales_orders o on o.id=x.order_id and o.total_amount=a.amount and o.payment_status='paid'
where a.status='paid' and not a.test_mode and a.verified_at is not null;

-- Keep the stock reservation, server verification, sale payment, invoice and
-- gateway audit trail. Only the central GL routing changes for brand sales.
do $migration$
declare
  body text := pg_catalog.pg_get_functiondef('public.apply_eps_verification(uuid,text,numeric,text,text,text,uuid)'::regprocedure);
  account_start text := '  select id into clearing_id from public.accounting_accounts';
  payment_start text := '  insert into public.sale_payments(';
  journal_start text := '  insert into public.journal_entries(';
  paid_start text := '  update public.eps_payment_attempts set status=''paid'',';
begin
  if cardinality(string_to_array(body,account_start))<>2 or cardinality(string_to_array(body,payment_start))<>2
    or cardinality(string_to_array(body,journal_start))<>2 or cardinality(string_to_array(body,paid_start))<>2
  then raise exception 'Unexpected EPS verification function'; end if;
  body:=replace(body,account_start,$branch$  if exists (select from public.attara_checkouts x where x.order_id=sale.id) then
    if not exists (select from public.attara_checkouts x where x.order_id=sale.id
        and x.customer_id=a.profile_id and x.customer_id=sale.customer_profile_id
        and x.items=public.attara_checkout_items(sale.id) and a.amount=sale.total_amount
        and sale.sales_source='website' and coalesce(sale.service_amount,0)=0) then
      update public.eps_payment_attempts set status='review_required',eps_transaction_id=left(requested_eps_id,200),
        verified_at=now(),verification_error='attara_order_changed',verification_lease_until=null,updated_at=now() where id=a.id;
      return 'review_required';
    end if;
    journal_id:=null;
  else
$branch$||account_start);
  body:=replace(body,payment_start,E'  end if;\n'||payment_start);
  body:=replace(body,journal_start,E'  if journal_id is not null then\n'||journal_start);
  body:=replace(body,paid_start,E'  end if;\n'||paid_start);
  execute body;
end $migration$;

-- Runs after issue_invoice_for_paid_eps_order. Existing warehouse assignment
-- reuses this generated challan even if it happens several hours later.
create function public.attara_capture_receipt() returns trigger
language plpgsql security definer set search_path='' as $$
declare receiver uuid;
begin
  if not exists(select from public.attara_checkouts where order_id=new.order_id) then return new; end if;
  select received_by into strict receiver from public.sale_payments
    where id=new.sale_payment_id and order_id=new.order_id and status='received' and amount=new.amount;
  if new.journal_entry_id is not null or new.verified_at is null or new.eps_transaction_id is null then
    raise exception 'Invalid Al Attara receipt';
  end if;
  insert into public.attara_receipts(order_id,attempt_id,payment_id,paid_at,gross,fee,seller)
    values(new.order_id,new.id,new.sale_payment_id,new.verified_at,new.amount,round(new.amount*0.0398,2),public.attara_seller());
  if not exists(select from public.sale_documents where order_id=new.order_id and document_type='delivery_challan' and status='generated') then
    perform public.generate_sale_document(receiver,new.order_id,'delivery_challan');
  end if;
  return new;
end $$;
create trigger zz_attara_receipt after update of status on public.eps_payment_attempts
  for each row when (new.status='paid' and old.status is distinct from new.status and not new.test_mode)
  execute function public.attara_capture_receipt();

-- The central returns flow would pay from SEN's cashbook. Do not mix books.
create function public.attara_guard_cashbook() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='sales_return_refunds' then
    if exists(select from public.sales_returns s join public.attara_receipts r on r.order_id=s.order_id
        where s.id=new.return_id and not r.legacy) then
      raise exception 'Al Attara refunds cannot be paid from the SEN cashbook';
    end if;
  elsif exists(select from public.attara_receipts where payment_id=new.sale_payment_id and not legacy) then
    raise exception 'Al Attara receipt belongs to a separate cashbook';
  end if;
  return new;
end $$;
create trigger attara_protect_returns before insert on public.sales_return_refunds
  for each row execute function public.attara_guard_cashbook();
create trigger attara_protect_receipts before insert or update of sale_payment_id on public.cashbook_entries
  for each row when (new.sale_payment_id is not null) execute function public.attara_guard_cashbook();

-- Private read model. No raw payment, profile, document snapshots or SEN
-- internal notes are returned to the panel. Current custody is derived once.
create view public.attara_order_book with (security_invoker=true) as
select r.order_id,o.order_number,r.paid_at,r.gross,r.fee,r.net,r.seller,r.legacy,
  o.customer_profile_id, o.status, o.payment_status, o.shipping_address_snapshot as shipping,
  o.billing_identity_snapshot->>'full_name' as customer,
  o.billing_identity_snapshot->>'email' as email,
  w.id as request_id,w.request_no,w.state,w.requested_at,w.approved_at,w.closed_at,w.note,
  d.tracking_code,d.tracking_path,d.consignment_id,d.handed_off_at,
  case when carrier.stage in ('returned','partial_delivery','courier_cancelled') then carrier.stage
    when ev.stage in ('returned','delivered') then ev.stage
    when carrier.occurred_at>ev.recorded_at or ev.recorded_at is null then coalesce(carrier.stage,ev.stage)
    else ev.stage end as stage,
  stock.status='fully_released' and not stock.invoice_revision_pending as released,
  exists(select from public.steadfast_bookings where order_id=o.id) as booked,
  (o.status not in ('cancelled','draft') and o.payment_status='paid' and o.total_amount=r.gross
    and o.paid_amount=r.gross and coalesce(o.refunded_amount,0)=0 and p.status='received' and p.amount=r.gross
    and a.status='paid' and not a.test_mode and a.verified_at is not null
    and not exists(select from public.sales_returns where order_id=o.id)
    and coalesce(carrier.stage,'') not in ('returned','partial_delivery','courier_cancelled')
    and not exists(select from public.order_courier_events where order_id=o.id and stage in ('returned','partial_delivery','courier_cancelled'))
  ) as valid
from public.attara_receipts r
join public.attara_checkouts x on x.order_id=r.order_id
join public.sales_orders o on o.id=r.order_id and o.customer_profile_id=x.customer_id
  and o.sales_source='website' and coalesce(o.service_amount,0)=0
  -- The purchase belongs to the recorded seller even if the catalogue later
  -- changes. Never follow replacement lines or a reassigned customer.
  and x.items=(select jsonb_object_agg(i.id,jsonb_build_array(i.product_id,i.variation_id,i.quantity,i.line_total))
    from public.sales_order_items i where i.order_id=o.id)
join public.sale_payments p on p.id=r.payment_id and p.order_id=r.order_id
join public.eps_payment_attempts a on a.id=r.attempt_id and a.order_id=r.order_id and a.profile_id=x.customer_id
left join public.order_courier_deliveries d on d.order_id=r.order_id
left join public.sales_stock_out_requests stock on stock.sales_order_id=r.order_id
left join lateral (select stage,recorded_at from public.order_courier_events where order_id=r.order_id order by id desc limit 1) ev on true
-- Match the actual parcel, including when a tracking code has been replaced.
left join lateral (
  select occurred_at,case
    when state in ('returned','cancelled_return_received') then 'returned'
    when state like 'partial%' then 'partial_delivery'
    when state like 'cancelled%' then 'courier_cancelled'
    when state in ('hold','on_hold') then 'on_hold'
    when state='picked_up' then 'in_transit'
    when state in ('delivered','in_transit','out_for_delivery') then state end as stage
  from (
    select occurred_at,lower(provider_status) as state from public.steadfast_delivery_events
      where order_id=o.id and consignment_id=d.consignment_id and kind='delivery_status'
    union all
    select status_checked_at,lower(delivery_status) from public.steadfast_tracking_cache
      where order_id=o.id and tracking_code=d.tracking_code and consignment_id is not distinct from d.consignment_id
        and status_checked_at is not null and delivery_status is not null
  ) updates where not d.is_demo order by occurred_at desc limit 1
) carrier on true
left join lateral (select * from public.attara_withdrawals where order_id=r.order_id order by request_no desc limit 1) w on true;
revoke all on public.attara_order_book from public,anon,authenticated,service_role;
grant select on public.attara_checkouts,public.attara_order_book to service_role;

-- Separate cashbook. Approval alone does not move money. A debit is only
-- recognised when SEN records the transfer after paying the brand.
create view public.attara_cashbook with (security_invoker=true) as
  select order_id,paid_at as entered_at,'EPS'::text as kind,gross as amount from public.attara_receipts where not legacy
  union all select order_id,paid_at,'Fee',-fee from public.attara_receipts where not legacy
  union all select order_id,closed_at,'Withdrawal',-amount from public.attara_withdrawals where state='paid';
revoke all on public.attara_cashbook from public,anon,authenticated;
grant select on public.attara_cashbook to service_role;

create function public.attara_orders_page(term text, category text, start_at integer)
returns jsonb language sql stable security definer set search_path='' as $$
  with orders as materialized (
    select order_id,order_number,paid_at,gross,case when not legacy then fee end fee,
      case when not legacy then net end net,customer,shipping->>'recipient_name' as recipient,
      shipping->>'phone' as phone,stage,released,request_id,request_no,requested_at,approved_at,closed_at,note,valid,
      case when legacy then 'legacy' when state='paid' then 'paid'
        when not valid then 'held' when state in ('pending','approved') then state else 'available' end as balance,
      state
    from public.attara_order_book
  ), matches as (
    select * from orders where (category='' or category=balance or (category='requests' and request_no is not null))
      and (term='' or strpos(lower(concat_ws(' ',order_number,customer,recipient,phone,request_no)),lower(term))>0)
  )
  select jsonb_build_object('count',(select count(*) from matches),'totals',
    (select jsonb_build_object('gross',coalesce(sum(gross) filter(where balance<>'legacy'),0),
      'fees',coalesce(sum(fee),0),'available',coalesce(sum(net) filter(where balance='available'),0),
      'pending',coalesce(sum(net) filter(where balance in ('pending','approved')),0),
      'paid',coalesce(sum(net) filter(where balance='paid'),0),'held',coalesce(sum(net) filter(where balance='held'),0)) from orders),
    'rows',coalesce((select jsonb_agg(t) from (
      select * from matches order by paid_at desc,order_id limit 20 offset greatest(start_at,0)) t),'[]'::jsonb));
$$;

create function public.attara_order_action(
  owner_key uuid, editor_key uuid, order_key uuid, operation text, request_key uuid default null,
  memo text default null, code text default null, path text default null, consignment text default null, stage text default null
) returns void language plpgsql security definer set search_path='' as $$
declare
  sale public.attara_order_book%rowtype;
  note_text text:=nullif(btrim(memo),'');
  target_key uuid:=order_key;
begin
  if coalesce(auth.role(),'')<>'service_role' or not exists(
    select from public.attara_owners o join public.profiles p on p.id=o.profile_id
    where o.profile_id=owner_key and p.role='admin' and p.status='active' and p.archived_at is null
  ) or (editor_key is not null and not exists (
    select from public.attara_editors where id=editor_key and owner_id=owner_key
  )) then raise exception using errcode='42501',message='Panel access required.'; end if;
  -- Same lock order as the payment, courier and return routines. Re-read the
  -- latest request *after* taking the lock, including after a concurrent POST.
  perform o.id from public.sales_orders o join public.attara_receipts r on r.order_id=o.id
    where o.id=order_key for update of o,r;
  select * into sale from public.attara_order_book where order_id=order_key;
  if not found then raise exception using errcode='42501',message='Order unavailable.'; end if;
  if operation='courier' then
    if sale.valid is not true or sale.released is not true or sale.stage in ('delivered','returned')
      or (stage is null and sale.tracking_code is not null) then
      raise exception using errcode='22023',message='Check the warehouse release and current delivery status.';
    end if;
    perform public.record_order_courier_update(owner_key,order_key,null,code,path,consignment,stage,note_text);
  else
    if sale.legacy or (operation<>'reject' and sale.valid is not true) or sale.net<=0 then
      raise exception using errcode='22023',message='Order is not eligible for settlement.';
    end if;
    if operation='request' then
      if editor_key is null or (sale.state is not null and sale.state<>'rejected') or sale.request_id is distinct from request_key then
        raise exception using errcode='22023',message='Only a brand admin can request an available balance. Refresh this order.';
      end if;
      insert into public.attara_withdrawals(order_id,amount,requested_by)
        values(order_key,sale.net,editor_key) returning id into target_key;
    else
      if editor_key is not null or request_key is null or request_key is distinct from sale.request_id then
        raise exception using errcode='42501',message='Super admin and current request required.';
      end if;
      target_key:=request_key;
      if operation in ('reject','paid') and (note_text is null or length(note_text)>200) then
        raise exception using errcode='22023',message='Enter a reason or payment reference (up to 200 characters).';
      end if;
      if operation='approve' and sale.state='pending' then
        update public.attara_withdrawals set state='approved',approved_at=clock_timestamp(),approved_by=owner_key where id=request_key;
      elsif (operation='paid' and sale.state='approved') or (operation='reject' and sale.state in ('approved','pending')) then
        update public.attara_withdrawals set state=case when operation='paid' then 'paid' else 'rejected' end,
          closed_at=clock_timestamp(),closed_by=owner_key,note=note_text where id=request_key;
      else
        raise exception using errcode='22023',message='The request has changed. Refresh and check its status.';
      end if;
    end if;
  end if;
  insert into public.attara_audit(owner_id,editor_id,operation,target)
    values(owner_key,editor_key,'order.'||operation,target_key::text);
end $$;
revoke all on function public.attara_checkout_items(uuid),public.attara_capture_checkout(),public.attara_seller(),
  public.attara_capture_receipt(),public.attara_guard_cashbook(),public.attara_orders_page(text,text,integer),
  public.attara_order_action(uuid,uuid,uuid,text,uuid,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.attara_checkout_items(uuid),public.attara_orders_page(text,text,integer),
  public.attara_order_action(uuid,uuid,uuid,text,uuid,text,text,text,text,text) to service_role;
notify pgrst,'reload schema';
commit;
