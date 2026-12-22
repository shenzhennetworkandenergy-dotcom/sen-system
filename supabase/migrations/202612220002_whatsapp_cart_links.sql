-- Business WhatsApp prepares a selection in the customer's one real cart.
-- A link is a locator, never a login credential or a stock reservation.
create table public.whatsapp_cart_links (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles(id),
  request_id uuid not null,
  profile_id uuid not null references public.profiles(id),
  recipient text not null,
  cart_id uuid not null references public.shopping_carts(id),
  selection jsonb not null,
  item_ids uuid[] not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  order_id uuid references public.sales_orders(id),
  unique (created_by, request_id)
);
alter table public.whatsapp_cart_links enable row level security;
revoke all on public.whatsapp_cart_links from public, anon, authenticated;
grant select on public.whatsapp_cart_links to service_role;

-- Match the EPS unit price and its single-warehouse requirement.
create view public.whatsapp_cart_options with (security_invoker=true) as
select p.id product_id, v.id variation_id, p.name, p.model_number,
  coalesce(v.sku,p.sku) sku, v.combination_key configuration,
  round(case when v.id is null then coalesce(p.sale_price,p.regular_price)
             else coalesce(v.sale_price,v.regular_price) end,2) price,
  case when p.sold_individually then 1 else 99 end max_quantity
from public.products p
left join public.product_variations v on p.product_type='variable' and v.product_id=p.id and v.status='active'
where p.status='active' and p.archived_at is null and p.public_catalogue_visible
  and coalesce(p.currency,'BDT')='BDT' and (p.product_type<>'variable' or v.id is not null);
revoke all on public.whatsapp_cart_options from public, anon, authenticated;
grant select on public.whatsapp_cart_options to service_role;

create function public.whatsapp_cart_search(customer_id uuid, search_term text)
returns table(product_id uuid, variation_id uuid, name text, sku text, configuration text,
              price numeric, available int, existing int)
language sql stable security invoker set search_path='' as $$
  select p.product_id, p.variation_id, p.name, p.sku, p.configuration, p.price,
    least(p.max_quantity, greatest(0, floor(coalesce((
      select max(b.available) from public.inventory_balances b
      join public.warehouses w on w.id=b.warehouse_id and w.is_active
      where b.location_id is null and b.product_id=p.product_id
        and b.variation_id is not distinct from p.variation_id
    ),0))))::int,
    coalesce((select sum(i.quantity) from public.shopping_cart_items i
      join public.shopping_carts c on i.cart_id=c.id and c.profile_id=customer_id and c.status='active'
      where i.product_id=p.product_id and i.variation_id is not distinct from p.variation_id),0)::int
  from public.whatsapp_cart_options p
  where p.price>0 and length(trim(search_term)) between 1 and 80
    and strpos(lower(concat_ws(' ',p.name,p.sku,p.model_number,p.configuration)),lower(trim(search_term)))>0
  order by (lower(p.sku)=lower(trim(search_term))) desc,lower(p.name),p.sku limit 25
$$;

create function public.prepare_whatsapp_cart(
  actor_id uuid, customer_id uuid, phone_id text, destination text, operation_id uuid, lines jsonb
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  saved public.whatsapp_cart_links%rowtype;
  active_cart uuid;
  item uuid;
  qty integer;
  ids uuid[] := '{}';
  line record;
begin
  if coalesce(auth.role(),'') <> 'service_role' or not exists(
    select from public.profiles where id=actor_id and status='active' and archived_at is null and role in ('admin','employee')
  ) then raise exception 'Permission denied'; end if;
  perform pg_advisory_xact_lock(hashtextextended(operation_id::text,0));
  if not exists(
    select from public.profiles p join auth.users u on u.id=p.id and lower(u.email)=lower(p.email)
    where p.id=customer_id and p.role='customer' and p.status='active' and p.archived_at is null
      and u.deleted_at is null and u.email_confirmed_at is not null
  ) or not exists(
    select from public.company_whatsapp_directory(phone_id,null,false,'',destination,0) d
    where d.recipient=destination and d.customer_profile_id=customer_id
  ) then raise exception 'Link an active customer with a verified login email first.'; end if;
  select * into saved from public.whatsapp_cart_links where created_by=actor_id and request_id=operation_id;
  if found then
    if saved.profile_id<>customer_id or saved.recipient<>destination or saved.selection<>lines
      or saved.order_id is not null or saved.expires_at<=now() then raise exception 'Reopen the order and try again.'; end if;
    return saved.id;
  end if;
  if lines is null or jsonb_typeof(lines)<>'array' or jsonb_array_length(lines) not between 1 and 25 then
    raise exception 'Select 1 to 25 products.';
  end if;
  insert into public.shopping_carts(profile_id) values(customer_id)
    on conflict(profile_id) where status='active' do nothing;
  select id into strict active_cart from public.shopping_carts where profile_id=customer_id and status='active' for update;

  for line in select * from jsonb_to_recordset(lines)
    as x(product_id uuid,variation_id uuid,quantity integer,price numeric,existing integer)
  loop
    if not exists (select from public.whatsapp_cart_options p
      where p.product_id=line.product_id and p.variation_id is not distinct from line.variation_id
        and p.price>0 and p.price=line.price and line.quantity between 1 and p.max_quantity)
    then raise exception 'Product or price changed. Search again.'; end if;
    select id,quantity into item,qty from public.shopping_cart_items where cart_id=active_cart
      and product_id=line.product_id and variation_id is not distinct from line.variation_id for update;
    if item=any(ids) or coalesce(qty,0) is distinct from line.existing then
      raise exception 'Cart changed. Search again to review the current quantity.';
    end if;
    if item is null then
      insert into public.shopping_cart_items(cart_id,product_id,variation_id,quantity)
        values(active_cart,line.product_id,line.variation_id,line.quantity) returning id into item;
    elsif qty<>line.quantity then
      update public.shopping_cart_items set quantity=line.quantity,updated_at=now() where id=item;
    end if;
    ids := array_append(ids,item);
  end loop;
  if not exists (
    select from public.warehouses w where w.is_active and not exists (
      select from public.shopping_cart_items i where i.id=any(ids) and not exists (
        select from public.inventory_balances b where b.warehouse_id=w.id and b.location_id is null
          and b.product_id=i.product_id and b.variation_id is not distinct from i.variation_id and b.available>=i.quantity
      )
    )
  ) then raise exception 'No single warehouse has enough stock for this order.'; end if;
  update public.shopping_carts set updated_at=now() where id=active_cart;
  insert into public.whatsapp_cart_links(created_by,request_id,profile_id,recipient,cart_id,selection,item_ids)
    values(actor_id,operation_id,customer_id,destination,active_cart,lines,ids) returning id into saved.id;
  return saved.id;
end $$;

-- Lock the saved selection through the existing EPS checkout. No separate payment path.
create function public.checkout_whatsapp_cart(
  link_id uuid, actor_profile_id uuid, requested_address_id uuid, requested_notes text,
  requested_email text, requested_phone text, requested_operation_id uuid,
  requested_fingerprint text, requested_expected_total numeric, requested_item_ids uuid[],
  requested_personal_billing boolean default false
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  saved public.whatsapp_cart_links%rowtype;
  result uuid;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'Permission denied'; end if;
  select * into saved from public.whatsapp_cart_links
    where id=link_id and profile_id=actor_profile_id and expires_at>now() and order_id is null for update;
  if not found or cardinality(saved.item_ids) is distinct from cardinality(requested_item_ids)
    or not(saved.item_ids <@ requested_item_ids) then raise exception 'Order link unavailable'; end if;
  perform 1 from public.shopping_carts where id=saved.cart_id and profile_id=actor_profile_id and status='active' for update;
  if not found then raise exception 'Order link unavailable'; end if;
  perform 1 from public.shopping_cart_items where cart_id=saved.cart_id and id=any(saved.item_ids) for update;
  if exists (
    select from jsonb_array_elements(saved.selection) with ordinality as t(line,n)
    where not exists (
      select from public.shopping_cart_items i join public.whatsapp_cart_options p
        on p.product_id=i.product_id and p.variation_id is not distinct from i.variation_id
      where i.id=saved.item_ids[t.n] and i.cart_id=saved.cart_id
        and i.product_id=(line->>'product_id')::uuid and i.variation_id is not distinct from (line->>'variation_id')::uuid
        and i.quantity=(line->>'quantity')::int and p.price=(line->>'price')::numeric
    )
  ) then raise exception 'Your cart price or quantity changed. Review the current cart total before paying'; end if;
  result := public.customer_checkout_selected_cart_eps(
    actor_profile_id,requested_address_id,requested_notes,requested_email,requested_phone,requested_operation_id,
    requested_fingerprint,requested_expected_total,saved.item_ids,requested_personal_billing
  );
  update public.whatsapp_cart_links set order_id=result where id=saved.id;
  return result;
end $$;
revoke all on function public.whatsapp_cart_search(uuid,text),
  public.prepare_whatsapp_cart(uuid,uuid,text,text,uuid,jsonb),
  public.checkout_whatsapp_cart(uuid,uuid,uuid,text,text,text,uuid,text,numeric,uuid[],boolean)
  from public, anon, authenticated;
grant execute on function public.whatsapp_cart_search(uuid,text),
  public.prepare_whatsapp_cart(uuid,uuid,text,text,uuid,jsonb),
  public.checkout_whatsapp_cart(uuid,uuid,uuid,text,text,text,uuid,text,numeric,uuid[],boolean)
  to service_role;
notify pgrst,'reload schema';
