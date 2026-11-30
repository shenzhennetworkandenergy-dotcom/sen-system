begin;

alter table public.eps_checkout_requests
  add column stock_hold_expired_at timestamptz;

do $migration$
declare
  begin_definition text := pg_catalog.pg_get_functiondef(
    'public.begin_eps_payment(uuid,uuid,text)'::regprocedure
  );
  manage_definition text := pg_catalog.pg_get_functiondef(
    'public.manage_unpaid_eps_checkout(uuid,uuid,uuid,text)'::regprocedure
  );
  verify_definition text := pg_catalog.pg_get_functiondef(
    'public.apply_eps_verification(uuid,text,numeric,text,text,text,uuid)'::regprocedure
  );
  old_expiry_check text := $body$  if exists(select 1 from public.eps_checkout_requests where order_id=sale.id and payment_expires_at<now()) then raise exception 'Online checkout expired. Please contact SEN or place a new order'; end if;$body$;
  attempt_lookup text := $body$  select * into attempt from public.eps_payment_attempts where order_id=sale.id$body$;
  change_lookup text := $body$  if change_mode is null then return 'unavailable'; end if;$body$;
  status_result text := $body$    return requested_status;$body$;
begin
  if cardinality(string_to_array(begin_definition,old_expiry_check))<>2
    or cardinality(string_to_array(begin_definition,attempt_lookup))<>2
    or cardinality(string_to_array(manage_definition,change_lookup))<>2
    or cardinality(string_to_array(verify_definition,status_result))<>2
  then raise exception 'Expected EPS checkout functions changed'; end if;

  -- Validate the deadline before returning an existing gateway URL.
  execute replace(
    replace(begin_definition,old_expiry_check,''),
    attempt_lookup,replace(old_expiry_check,'<now()','<=clock_timestamp()') || chr(10) || attempt_lookup
  );

  -- Restore a verified unpaid checkout even when the customer did not ask
  -- separately to edit or remove it. A saved customer choice still takes precedence.
  execute replace(manage_definition,change_lookup,$body$  if change_mode is null then
    if (sale.status<>'confirmed' and checkout.stock_hold_expired_at is null)
      or not exists (
        select 1 from public.eps_payment_attempts
        where order_id=sale.id and status in ('failed','cancelled')
      )
      or exists (
        select 1 from public.eps_payment_attempts
        where order_id=sale.id and status not in ('failed','cancelled')
      )
    then return 'unavailable'; end if;
    change_mode := 'edit';
  end if;$body$);

  execute replace(verify_definition,status_result,$body$    if requested_status in ('failed','cancelled') then
      perform public.manage_unpaid_eps_checkout(sale.id,a.profile_id,requested_receiver_id,null);
    end if;
    return requested_status;$body$);
end
$migration$;

create or replace function public.expire_eps_unpaid_orders(requested_admin_id uuid) returns integer
language plpgsql security definer set search_path='' as $$
declare
  candidate record;
  handled integer := 0;
  result text;
  cutoff timestamptz := clock_timestamp();
begin
  if coalesce(auth.role(),'') <> 'service_role' or not exists (
    select 1 from public.profiles
    where id=requested_admin_id and role='admin' and status='active' and archived_at is null
  ) then raise exception 'Permission denied'; end if;

  for candidate in
    select o.id,c.profile_id,c.requested_change,c.payment_expires_at
    from public.eps_checkout_requests c
    join public.sales_orders o on o.id=c.order_id
    where c.cart_restored_at is null and c.discarded_at is null
      and (
        (o.status='confirmed' and o.paid_amount=0 and c.payment_expires_at<=cutoff
          and not exists (
            select 1 from public.eps_payment_attempts a where a.order_id=o.id
            and (a.status in ('paid','sandbox_paid','review_required') or a.eps_transaction_id is not null)
          )
          and not exists (
            select 1 from public.sales_order_items i where i.order_id=o.id
            and (i.allocated_quantity>0 or i.packed_quantity>0 or i.shipped_quantity>0)
          ))
        or (
          not exists (
            select 1 from public.eps_payment_attempts a where a.order_id=o.id
            and (a.status in ('initializing','ready','unknown','pending')
                 or (a.status='review_required' and c.requested_change='remove'))
          )
          and (
            c.requested_change is not null
            or ((o.status='confirmed' or c.stock_hold_expired_at is not null) and exists (
              select 1 from public.eps_payment_attempts a where a.order_id=o.id
              and a.status in ('failed','cancelled')
            ))
          )
        )
      )
    order by c.payment_expires_at,c.order_id limit 50 for update of o skip locked
  loop
    -- Recheck under the order lock, which is also held by EPS settlement.
    if exists (
      select 1 from public.eps_payment_attempts
      where order_id=candidate.id and status in ('initializing','ready','unknown','pending')
    ) then
      if candidate.payment_expires_at>cutoff or not exists (
        select 1 from public.sales_orders where id=candidate.id and status='confirmed' and paid_amount=0
      ) or exists (
        select 1 from public.eps_payment_attempts where order_id=candidate.id
        and (status in ('paid','sandbox_paid','review_required') or eps_transaction_id is not null
             or sale_payment_id is not null or journal_entry_id is not null)
      ) or exists (
        select 1 from public.sale_payments where order_id=candidate.id and amount>0
      ) or exists (
        select 1 from public.payment_transactions where order_id=candidate.id
        and status not in ('pending','processing','failed','cancelled')
      ) or exists (
        select 1 from public.sales_order_items where order_id=candidate.id
        and (allocated_quantity>0 or packed_quantity>0 or shipped_quantity>0)
      ) then continue; end if;

      -- Close the SEN order and release its inventory. Only an EPS verification
      -- may finalize the provider attempt. Late receipts go to SEN review.
      perform public.cancel_sales_order(requested_admin_id,candidate.id,'30-minute EPS stock hold expired');
      update public.eps_checkout_requests set stock_hold_expired_at=clock_timestamp()
      where order_id=candidate.id;
      handled := handled+1;
    else
      result := public.manage_unpaid_eps_checkout(
        candidate.id,candidate.profile_id,requested_admin_id,
        case when candidate.requested_change is null and candidate.payment_expires_at<=cutoff then 'edit' end
      );
      if result in ('restored','removed') then handled := handled+1; end if;
    end if;
  end loop;
  return handled;
end $$;

notify pgrst, 'reload schema';
commit;
