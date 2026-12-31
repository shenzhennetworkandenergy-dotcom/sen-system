begin;
alter table public.public_website_pages drop constraint public_website_pages_page_check;
alter table public.public_website_pages add constraint public_website_pages_page_check
  check (page in ('home','header','about','network','contact','automation'));
insert into public.public_website_pages(page) values ('automation');

-- Consumed only from the authenticated confirmation page. No stock or payment mutation.
create function public.confirm_automation_selection(
  actor_id uuid, request_id uuid, purpose text, subject_line text, selection jsonb
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  entry record;
  item public.products%rowtype;
  cart uuid;
  existing integer;
  available_qty numeric;
  quote_lines jsonb := '[]';
begin
  if auth.role() is distinct from 'service_role' or request_id is null or
     not exists (select 1 from public.profiles where id=actor_id and status='active' and archived_at is null) then
    raise exception 'Permission denied';
  end if;
  if purpose is null or purpose not in ('quote','cart') or jsonb_typeof(selection) is distinct from 'array'
     or jsonb_array_length(selection) not between 1 and 40
     or (select count(distinct value->>0) from jsonb_array_elements(selection)) <> jsonb_array_length(selection) then
    raise exception 'Invalid selection';
  end if;
  perform 1 from public.public_website_pages where page='automation' and coalesce(published->>'storeStatus','open')='open' for share;
  if not found then raise exception 'Store unavailable'; end if;
  if purpose='cart' then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor_id::text, 8));
    select id into cart from public.shopping_carts where profile_id=actor_id and currency='BDT' and status='active' for update;
    if cart is null then
      insert into public.shopping_carts(profile_id,currency) values(actor_id,'BDT') returning id into cart;
    end if;
    -- Never replace an existing cart or silently mix unrelated lines into checkout.
    if exists (select 1 from public.shopping_cart_items i where i.cart_id=cart and
      (i.variation_id is not null or not exists (select from jsonb_array_elements(selection) s
        where (s->>0)::uuid=i.product_id and (s->>1)::integer=i.quantity))) then
      raise exception 'Review existing SEN cart first';
    end if;
  end if;
  for entry in select (value->>0)::uuid as id, (value->>1)::integer as qty,
    (value->>2)::numeric as expected, value->>3 as currency from jsonb_array_elements(selection) order by 1
  loop
    select p.* into item from public.products p join public.business_categories b on b.id=p.business_category_id
      where p.id=entry.id and p.status='active' and p.public_catalogue_visible and p.archived_at is null
        and p.product_type='simple' and b.is_active and b.archived_at is null and b.slug='industrial-automation'
      for share of p,b;
    if not found or entry.qty is null or entry.qty not between 1 and 1000000 or entry.expected is null or
      coalesce(item.sale_price,item.regular_price) is distinct from entry.expected or
      item.currency::text is distinct from entry.currency or entry.currency is null then
      raise exception 'Selection changed';
    end if;
    if purpose='quote' then
      quote_lines := quote_lines || jsonb_build_array(jsonb_build_object('product_id',item.id,'variation_id',null,
        'quantity',entry.qty,'expected_price',round(entry.expected,2),'currency',entry.currency));
    else
      select sum(available) into available_qty from public.inventory_balances where product_id=item.id and variation_id is null;
      if entry.currency<>'BDT' or entry.qty>99 or coalesce(available_qty,0)<entry.qty then raise exception 'Stock changed'; end if;
      select quantity into existing from public.shopping_cart_items where cart_id=cart and product_id=item.id and variation_id is null for update;
      if not found then
        insert into public.shopping_cart_items(cart_id,product_id,quantity) values(cart,item.id,entry.qty);
      elsif existing<>entry.qty then raise exception 'Review existing SEN cart first';
      end if;
    end if;
  end loop;
  if purpose='quote' then
    return public.save_customer_catalogue_quotation(actor_id,request_id,subject_line,quote_lines);
  end if;
  return cart;
end $$;
revoke all on function public.confirm_automation_selection(uuid,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.confirm_automation_selection(uuid,uuid,text,text,jsonb) to service_role;
notify pgrst, 'reload schema';
commit;
