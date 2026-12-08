begin;

-- Checkout already writes an immutable cart snapshot for the order. Move only
-- the selected rows into that snapshot while holding the original cart lock.
create or replace function public.prepare_selected_checkout_cart(
  requested_profile_id uuid,
  requested_item_ids uuid[]
) returns uuid
language plpgsql set search_path='' as $$
declare
  active_cart public.shopping_carts%rowtype;
  checkout_cart_id uuid;
  moved_count integer;
begin
  if coalesce(cardinality(requested_item_ids),0)=0 then
    raise exception 'Select at least one cart item';
  end if;

  select * into active_cart from public.shopping_carts
  where profile_id=requested_profile_id and status='active' for update;
  if active_cart.id is null then raise exception 'Your cart has changed. Select the items again'; end if;

  update public.shopping_carts set status='abandoned' where id=active_cart.id;
  insert into public.shopping_carts(profile_id,currency)
  values(requested_profile_id,active_cart.currency) returning id into checkout_cart_id;
  update public.shopping_cart_items set cart_id=checkout_cart_id
  where cart_id=active_cart.id and id=any(requested_item_ids);
  get diagnostics moved_count=row_count;
  if moved_count<>cardinality(requested_item_ids) then
    raise exception 'Your cart has changed. Select the items again';
  end if;
  return active_cart.id;
end;
$$;

create or replace function public.customer_checkout_selected_cart_eps(
  actor_profile_id uuid, requested_address_id uuid, requested_notes text, requested_email text,
  requested_phone text, requested_operation_id uuid, requested_fingerprint text, requested_expected_total numeric,
  requested_item_ids uuid[]
) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  original_cart_id uuid;
  order_id uuid;
  previous_request public.eps_checkout_requests%rowtype;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'Permission denied'; end if;
  if requested_operation_id is null or coalesce(requested_fingerprint,'') !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid checkout request';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(requested_operation_id::text,0));
  select * into previous_request from public.eps_checkout_requests where operation_id=requested_operation_id;
  if found then
    if previous_request.profile_id is distinct from actor_profile_id
      or previous_request.fingerprint is distinct from requested_fingerprint then
      raise exception 'Checkout request was already used';
    end if;
    return previous_request.order_id;
  end if;

  original_cart_id := public.prepare_selected_checkout_cart(actor_profile_id,requested_item_ids);
  order_id := public.customer_checkout_cart_eps(
    actor_profile_id,requested_address_id,requested_notes,requested_email,requested_phone,
    requested_operation_id,requested_fingerprint,requested_expected_total
  );
  update public.shopping_carts set status='active',updated_at=now() where id=original_cart_id;
  return order_id;
end;
$$;

create or replace function public.customer_checkout_selected_cart_cod(
  actor_profile_id uuid, requested_address_id uuid, requested_notes text, requested_email text,
  requested_phone text, requested_expected_total numeric, requested_item_ids uuid[]
) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  original_cart_id uuid;
  new_order_id uuid;
begin
  if auth.uid() is distinct from actor_profile_id
    or not public.sen_checkout_portal_allowed(actor_profile_id) then
    raise exception 'Permission denied';
  end if;
  original_cart_id := public.prepare_selected_checkout_cart(actor_profile_id,requested_item_ids);
  new_order_id := public.customer_checkout_cart_cod(
    actor_profile_id,requested_address_id,requested_notes,requested_email,requested_phone
  );
  if (select total_amount from public.sales_orders where id=new_order_id) is distinct from requested_expected_total then
    raise exception 'Cart price or quantity changed. Review the total and try again';
  end if;
  update public.shopping_carts set status='active',updated_at=now() where id=original_cart_id;
  return new_order_id;
end;
$$;

revoke all on function public.prepare_selected_checkout_cart(uuid,uuid[]) from public,anon,authenticated,service_role;
revoke all on function public.customer_checkout_selected_cart_eps(uuid,uuid,text,text,text,uuid,text,numeric,uuid[]) from public,anon,authenticated;
grant execute on function public.customer_checkout_selected_cart_eps(uuid,uuid,text,text,text,uuid,text,numeric,uuid[]) to service_role;
revoke all on function public.customer_checkout_selected_cart_cod(uuid,uuid,text,text,text,numeric,uuid[]) from public,anon;
grant execute on function public.customer_checkout_selected_cart_cod(uuid,uuid,text,text,text,numeric,uuid[]) to authenticated;

notify pgrst, 'reload schema';
commit;
