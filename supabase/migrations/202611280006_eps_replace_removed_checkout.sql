begin;

create or replace function public.find_blocking_eps_product_checkout(
  requested_profile_id uuid,
  requested_product_id uuid,
  requested_variation_id uuid
) returns table(order_id uuid, fingerprint text, total_amount numeric, quantity numeric, expired boolean)
language sql stable security invoker set search_path='' as $$
  select checkout.order_id,checkout.fingerprint,sale.total_amount,item.quantity,
         checkout.payment_expires_at<=now()
  from public.eps_checkout_requests checkout
  join public.sales_orders sale on sale.id=checkout.order_id
  join public.sales_order_items item on item.order_id=sale.id
  where checkout.profile_id=requested_profile_id and sale.customer_profile_id=requested_profile_id
    and checkout.cart_restored_at is null and checkout.discarded_at is null
    and sale.status='confirmed' and sale.paid_amount=0
    and item.product_id=requested_product_id
    and item.variation_id is not distinct from requested_variation_id
    -- A removal request prevents another SEN payment on the old order.
    -- Keep its reservation and reconciliation while allowing a separate order.
    and (
      checkout.requested_change is distinct from 'remove'
      or exists (
        select 1 from public.eps_payment_attempts attempt
        where attempt.order_id=sale.id
          and (attempt.status in ('paid','sandbox_paid','review_required')
               or attempt.eps_transaction_id is not null
               or attempt.sale_payment_id is not null or attempt.journal_entry_id is not null)
      )
      or exists (
        select 1 from public.payment_transactions payment
        where payment.order_id=sale.id and payment.status not in ('pending','processing','failed','cancelled')
      )
      or exists (select 1 from public.sale_payments payment where payment.order_id=sale.id and payment.amount>0)
    )
  order by checkout.created_at desc,checkout.order_id,item.id
  limit 1;
$$;

do $migration$
declare
  verification_definition text := pg_catalog.pg_get_functiondef(
    'public.apply_eps_verification(uuid,text,numeric,text,text,text,uuid)'::regprocedure
  );
  management_definition text := pg_catalog.pg_get_functiondef(
    'public.manage_unpaid_eps_checkout(uuid,uuid,uuid,text)'::regprocedure
  );
  expiry_definition text := pg_catalog.pg_get_functiondef(
    'public.expire_eps_unpaid_orders(uuid)'::regprocedure
  );
  old_verification_guard text := $guard$      where checkout.order_id=sale.id and checkout.requested_change='remove'
        and checkout.payment_expires_at<=now()$guard$;
  new_verification_guard text := $guard$      where checkout.order_id=sale.id and checkout.requested_change='remove'$guard$;
  old_management_guard text := $guard$  if coalesce(sale.paid_amount,0) <> 0 or sale.status not in ('confirmed','cancelled')$guard$;
  new_management_guard text := $guard$  -- Keep a removed checkout off the cart when a receipt needs manual review.
  if checkout.requested_change='remove' and exists (
    select 1 from public.eps_payment_attempts
    where order_id=sale.id and status='review_required'
  ) then return 'blocked'; end if;

  if coalesce(sale.paid_amount,0) <> 0 or sale.status not in ('confirmed','cancelled')$guard$;
  old_expiry_guard text := $guard$          and a.status in ('initializing','ready','unknown','pending')$guard$;
  new_expiry_guard text := $guard$          and (a.status in ('initializing','ready','unknown','pending')
               or (a.status='review_required' and c.requested_change='remove'))$guard$;
begin
  if cardinality(string_to_array(verification_definition,old_verification_guard))<>2
    or cardinality(string_to_array(management_definition,old_management_guard))<>2
    or cardinality(string_to_array(expiry_definition,old_expiry_guard))<>2 then
    raise exception 'Expected EPS verification or reconciliation guard changed';
  end if;
  execute replace(verification_definition,old_verification_guard,new_verification_guard);
  execute replace(management_definition,old_management_guard,new_management_guard);
  execute replace(expiry_definition,old_expiry_guard,new_expiry_guard);
end
$migration$;

commit;
