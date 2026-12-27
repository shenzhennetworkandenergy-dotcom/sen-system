begin;

-- A delegated editor has one stock location. Never infer it from a product
-- default, name fragment, or the first active inventory balance.
create or replace function public.attara_dhaka_warehouse()
returns uuid language sql stable security invoker set search_path = '' as $$
  select case when count(*) = 1 and bool_and(w.is_active) then (array_agg(w.id))[1] end
  from public.warehouses w
  where upper(btrim(w.country_code)) = 'BD'
    and (upper(btrim(w.code)) = 'SEN-DHAKA-BD' or lower(btrim(w.name)) = 'dhaka warehouse');
$$;
revoke all on function public.attara_dhaka_warehouse() from public,anon,authenticated;
grant execute on function public.attara_dhaka_warehouse() to service_role;

-- Keep the existing single-transaction catalogue/stock update. The server
-- supplies the editor identity from the panel session, never from form data.
create or replace function public.attara_edit_product(
  owner_profile uuid, editor uuid, item_id uuid, expected_version timestamptz,
  item_name text, regular numeric, sale numeric, copy_changes jsonb,
  warehouse uuid, expected_units numeric, available_units numeric
) returns text language plpgsql security invoker set search_path = '' as $$
declare
  item public.products%rowtype;
  assigned uuid;
  current_units numeric;
  reason uuid;
  movement uuid;
  stock text;
begin
  perform 1 from public.attara_owners o join public.profiles a on a.id=o.profile_id
    where o.profile_id=owner_profile and a.role='admin' and a.status='active' and a.archived_at is null
    for share of o,a;
  if not found or not exists (select 1 from public.effective_permissions_for_profile(owner_profile)
                             where permission_key='products.edit') then
    raise exception 'Brand access required' using errcode='42501';
  end if;
  if editor is not null then
    perform 1 from public.attara_editors e where e.id=editor and e.owner_id=owner_profile for share;
    if not found then raise exception 'Brand access required' using errcode='42501'; end if;
  end if;

  select p.* into item from public.products p join public.business_categories c on c.id=p.business_category_id
    where p.id=item_id and p.status<>'archived' and c.is_active and c.archived_at is null
      and lower(c.name)='fragrances & perfumery' for update of p;
  if not found then raise exception 'Product unavailable' using errcode='P0002'; end if;
  if item.updated_at is distinct from expected_version then
    raise exception 'Product changed' using errcode='AA409';
  end if;
  if item_name is null or length(btrim(item_name)) not between 1 and 200
     or regular<0 or sale<0 or sale>regular or regular<>round(regular,2) or sale<>round(sale,2)
     or length(copy_changes->>'short_description')>4000 or length(copy_changes->>'description')>20000 then
    raise exception 'Invalid product details' using errcode='22023';
  end if;

  stock := item.stock_status;
  if available_units is not null then
    if editor is not null then
      select w.id into assigned from public.warehouses w
        where w.id=public.attara_dhaka_warehouse() and w.is_active for share;
      if not found then raise exception 'Dhaka warehouse unavailable' using errcode='AA423'; end if;
      if warehouse is not null and warehouse<>assigned then
        raise exception 'Stock location is not permitted' using errcode='42501';
      end if;
      warehouse:=assigned;
    end if;
    if warehouse is null or expected_units is null or expected_units<0 or expected_units<>trunc(expected_units)
       or available_units not between 0 and 999999999 or available_units<>trunc(available_units)
       or item.product_type<>'simple' or not item.manage_stock or item.serial_tracking_required
       or item.batch_tracking_enabled or not exists(select 1 from public.warehouses w where w.id=warehouse and w.is_active)
       or exists(select 1 from public.inventory_balances b where b.product_id=item_id
                 and (editor is null or b.warehouse_id=warehouse)
                 and (b.variation_id is not null or b.location_id is not null)) then
      raise exception 'Use central stock management' using errcode='AA422';
    end if;
    -- Match the same unallocated balance used by admin_adjust_inventory.
    -- Lock even a first receipt so concurrent sales/receipts cannot overwrite the count.
    insert into public.inventory_balances(product_id,warehouse_id)
      values(item_id,warehouse) on conflict do nothing;
    select b.available into strict current_units from public.inventory_balances b
      where b.product_id=item_id and b.warehouse_id=warehouse and b.variation_id is null
        and b.location_id is null for update;
    if current_units<>expected_units then
      raise exception 'Stock changed' using errcode='AA409';
    end if;
    if current_units<>available_units then
      select r.id into reason from public.stock_adjustment_reasons r
        where r.key='manual_count' and r.is_active and r.direction='both';
      if reason is null then raise exception 'Manual count unavailable' using errcode='AA422'; end if;
      movement := public.admin_adjust_inventory(owner_profile,warehouse,item_id,null,
        available_units-current_units,reason,'Al Attara · stock count · '||coalesce(editor,owner_profile)::text);
      select case when sum(b.available)>=1 then 'in_stock' else 'out_of_stock' end into stock
        from public.inventory_balances b where b.product_id=item_id;
    end if;
  end if;

  -- Leave identifiers, category, publication state, costs, photos and untouched rich text intact.
  update public.products set name=btrim(item_name),regular_price=regular,sale_price=sale,
    short_description=case when copy_changes ? 'short_description' then copy_changes->>'short_description' else item.short_description end,
    description=case when copy_changes ? 'description' then copy_changes->>'description' else item.description end,
    stock_status=stock,updated_by=owner_profile,updated_at=clock_timestamp()
    where id=item_id;
  insert into public.attara_audit(owner_id,editor_id,operation,target)
    values(owner_profile,editor,'product.edit',item_id::text);
  if movement is not null then
    insert into public.attara_audit(owner_id,editor_id,operation,target)
      values(owner_profile,editor,'product.stock',movement::text);
  end if;
  return item.slug;
end $$;
revoke all on function public.attara_edit_product(uuid,uuid,uuid,timestamptz,text,numeric,numeric,jsonb,uuid,numeric,numeric)
  from public,anon,authenticated;
grant execute on function public.attara_edit_product(uuid,uuid,uuid,timestamptz,text,numeric,numeric,jsonb,uuid,numeric,numeric)
  to service_role;

-- Assign every new delegated product to Dhaka. Only simple products take an opening count.
-- Central product entry and super-admin stock selection are unchanged.
create or replace function public.attara_create_product(
  owner_profile uuid, editor uuid, requested_product jsonb, requested_category_id uuid, opening_units numeric
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  assigned uuid;
  saved uuid;
  item public.products%rowtype;
begin
  perform 1 from public.attara_editors e
    join public.attara_owners o on o.profile_id=e.owner_id
    join public.profiles a on a.id=o.profile_id
    where e.id=editor and e.owner_id=owner_profile and a.role='admin'
      and a.status='active' and a.archived_at is null for share of e,o,a;
  if not found then raise exception 'Brand access required' using errcode='42501'; end if;
  perform 1 from public.business_categories c join public.product_categories s on s.business_category_id=c.id
    where c.id=(requested_product->>'business_category_id')::uuid and c.is_active and c.archived_at is null
      and lower(c.name)='fragrances & perfumery' and s.id=requested_category_id and s.is_active for share of c,s;
  if not found or coalesce(requested_product->>'product_type','') not in ('simple','variable')
    or (requested_product->>'product_type'='variable' and opening_units<>0)
    or coalesce(requested_product->>'status','') not in ('active','draft')
    or opening_units is null or opening_units not between 0 and 999999999 or opening_units<>trunc(opening_units) then
    raise exception 'Invalid fragrance or opening quantity' using errcode='22023';
  end if;
  select w.id into assigned from public.warehouses w
    where w.id=public.attara_dhaka_warehouse() and w.is_active for share;
  if not found then raise exception 'Dhaka warehouse unavailable' using errcode='AA423'; end if;
  if requested_product->>'product_type'='simple' then
    requested_product:=requested_product || jsonb_build_object(
      'stock_status','out_of_stock','manage_stock',true,'serial_tracking_required',false,'batch_tracking_enabled',false
    );
  end if;
  saved:=public.admin_save_product(owner_profile,null,requested_product,requested_category_id);
  update public.products set default_warehouse_id=assigned where id=saved returning * into strict item;
  if opening_units>0 then
    perform public.attara_edit_product(owner_profile,editor,saved,item.updated_at,item.name,
      item.regular_price,item.sale_price,'{}'::jsonb,assigned,0,opening_units);
  end if;
  return saved;
end $$;
revoke all on function public.attara_create_product(uuid,uuid,jsonb,uuid,numeric) from public,anon,authenticated;
grant execute on function public.attara_create_product(uuid,uuid,jsonb,uuid,numeric) to service_role;

notify pgrst,'reload schema';
commit;
