-- Local, rollback-only test using the Al Attara review fixtures.
begin;
set local request.jwt.claim.role = 'service_role';
set local role service_role;
do $$
declare
  actor uuid;
  delegate uuid;
  item public.products%rowtype;
  other_id uuid;
  wh uuid:=public.attara_dhaka_warehouse();
  changed public.products%rowtype;
  version timestamptz;
  linked integer;
begin
  select owner_id,id into strict actor,delegate from public.attara_editors where email='editor@alattara.test';
  select * into strict item from public.products where sku='SEN-AL-ATTARA-COMBO-PACK-01-5-15-ML';
  select id into strict other_id from public.products where business_category_id<>item.business_category_id
    and status<>'archived' limit 1;
  if wh is null then
    insert into public.warehouses(code,name,country_code,country_name)
      values('SEN-DHAKA-BD','Dhaka Warehouse','BD','Bangladesh') returning id into wh;
  end if;
  insert into public.inventory_balances(product_id,warehouse_id) values(item.id,wh) on conflict do nothing;
  update public.inventory_balances set on_hand=12,reserved=2,damaged=1,unavailable=1
    where product_id=item.id and warehouse_id=wh and location_id is null and variation_id is null;
  begin
    perform public.attara_edit_product(actor,delegate,other_id,item.updated_at,'Invalid',1,null,'{}',null,null,null);
    raise exception 'Accepted another business category';
  exception when no_data_found then null;
  end;
  begin
    perform public.attara_edit_product(actor,gen_random_uuid(),item.id,item.updated_at,'Invalid',1,null,'{}',null,null,null);
    raise exception 'Accepted an unassigned editor';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.attara_edit_product(actor,delegate,item.id,item.updated_at,'Invalid',1,2,'{}',wh,8,0);
    raise exception 'Accepted an invalid sale price';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.attara_edit_product(actor,delegate,item.id,item.updated_at,'Invalid',1,null,'{}',wh,9,0);
    raise exception 'Accepted a stale count';
  exception when sqlstate 'AA409' then null;
  end;
  perform public.attara_edit_product(actor,delegate,item.id,item.updated_at,'New name',500,450.25,
    '{"short_description":"New copy"}',wh,8,0);
  select * into strict changed from public.products where id=item.id;
  assert changed.name='New name' and changed.sale_price=450.25 and changed.regular_price=500;
  assert changed.short_description='New copy' and changed.description is not distinct from item.description;
  assert changed.sku=item.sku and changed.slug=item.slug and changed.status=item.status;
  assert changed.public_catalogue_visible=item.public_catalogue_visible;
  assert exists(select 1 from public.inventory_balances where product_id=item.id and warehouse_id=wh
    and on_hand=4 and reserved=2 and damaged=1 and unavailable=1 and available=0);
  assert exists(select 1 from public.attara_audit a join public.inventory_movement_items m on m.movement_id::text=a.target
    where a.operation='product.stock' and a.editor_id=delegate and m.product_id=item.id
      and m.warehouse_id=wh and m.quantity_delta=-8);

  begin
    perform public.attara_edit_product(actor,delegate,item.id,item.updated_at,'Stale',1,null,'{}',null,null,null);
    raise exception 'Accepted a stale price';
  exception when sqlstate 'AA409' then null;
  end;
  select count(*) into linked from public.inventory_movement_items where product_id=item.id and warehouse_id=wh;
  perform public.attara_edit_product(actor,null,item.id,changed.updated_at,changed.name,600,null,'{}',null,null,null);
  select updated_at into version from public.products where id=item.id and sale_price is null and regular_price=600;
  assert version is not null;
  assert (select count(*) from public.inventory_movement_items where product_id=item.id and warehouse_id=wh)=linked,
    'Price-only change created a stock movement';
  update public.products set status='archived' where id=item.id;
  begin
    perform public.attara_edit_product(actor,delegate,item.id,version,'Invalid',1,null,'{}',null,null,null);
    raise exception 'Accepted an archived product';
  exception when no_data_found then null;
  end;
end $$;
rollback;
