-- Use only with the local Al Attara review fixtures.
begin;
set local request.jwt.claim.role = 'service_role';
set local role service_role;
do $$
declare
  actor uuid;
  delegate uuid;
  dhaka uuid:=public.attara_dhaka_warehouse();
  other uuid:=gen_random_uuid();
  item public.products%rowtype;
  payload jsonb;
  sub uuid;
  saved uuid;
  units int;
  previous int:=3;
begin
  select owner_id,id into strict actor,delegate from public.attara_editors where email='editor@alattara.test';
  select * into strict item from public.products where sku='SEN-AL-ATTARA-COMBO-PACK-01-5-15-ML';
  select id into strict sub from public.product_categories where business_category_id=item.business_category_id and is_active limit 1;
  if dhaka is null then
    insert into public.warehouses(code,name,country_code,country_name)
      values('SEN-DHAKA-BD','Dhaka Warehouse','BD','Bangladesh') returning id into dhaka;
  end if;
  insert into public.warehouses(id,code,name,country_code,country_name)
    values(other,'TEST-'||other,'Second warehouse','BD','Bangladesh');
  assert public.attara_dhaka_warehouse()=dhaka;
  payload:=jsonb_build_object('name','Test fragrance','sku','SEN-AL-ATTARA-QA-DHAKA','slug','qa-dhaka',
    'model_number','QA-DHAKA','product_type','simple','status','draft','stock_status','in_stock','regular_price',350,'currency','BDT',
    'brand_id',item.brand_id,'business_category_id',item.business_category_id,'sen_business_category',item.sen_business_category);
  saved:=public.attara_create_product(actor,delegate,payload,sub,3);
  select * into strict item from public.products where id=saved;
  assert item.default_warehouse_id=dhaka and item.stock_status='in_stock' and not item.serial_tracking_required;
  assert (select available from public.inventory_balances where product_id=saved and warehouse_id=dhaka)=3;
  -- A super admin can still add stock elsewhere. Even a different product default cannot route an editor there.
  perform public.attara_edit_product(actor,null,saved,item.updated_at,item.name,350,null,'{}',other,0,9);
  update public.products set default_warehouse_id=other where id=saved returning * into strict item;
  begin
    perform public.attara_edit_product(actor,delegate,saved,item.updated_at,item.name,350,null,'{}',other,9,0);
    raise exception 'Editor changed another warehouse';
  exception when insufficient_privilege then null;
  end;
  foreach units in array array[6,2,0] loop
    perform public.attara_edit_product(actor,delegate,saved,item.updated_at,item.name,350,null,'{}',null,previous,units);
    select * into strict item from public.products where id=saved;
    assert (select available from public.inventory_balances where product_id=saved and warehouse_id=dhaka)=units;
    assert (select available from public.inventory_balances where product_id=saved and warehouse_id=other)=9;
    assert item.stock_status='in_stock' and item.default_warehouse_id=other;
    previous:=units;
  end loop;

  payload:=payload || '{"model_number":"QA-EMPTY","sku":"SEN-AL-ATTARA-QA-EMPTY","slug":"qa-empty"}'::jsonb;
  begin
    perform public.attara_create_product(actor,delegate,payload,sub,1.5);
    raise exception 'Accepted fractional units';
  exception when invalid_parameter_value then null;
  end;
  update public.warehouses set is_active=false where id=dhaka;
  assert public.attara_dhaka_warehouse() is null;
  begin
    perform public.attara_create_product(actor,delegate,payload,sub,1);
    raise exception 'Created a product without an active Dhaka warehouse';
  exception when sqlstate 'AA423' then null;
  end;
  begin
    perform public.attara_edit_product(actor,delegate,saved,item.updated_at,item.name,350,null,'{}',null,0,1);
    raise exception 'Adjusted stock without an active Dhaka warehouse';
  exception when sqlstate 'AA423' then null;
  end;
  perform public.attara_edit_product(actor,delegate,saved,item.updated_at,item.name,325,null,'{}',null,null,null);
  update public.warehouses set is_active=true where id=dhaka;
  saved:=public.attara_create_product(actor,delegate,payload,sub,0);
  assert exists(select 1 from public.products where id=saved and default_warehouse_id=dhaka and stock_status='out_of_stock');
  assert not exists(select 1 from public.inventory_movement_items where product_id=saved);
  payload:=payload || '{"model_number":"QA-VAR","sku":"SEN-AL-ATTARA-QA-VAR","slug":"qa-var","product_type":"variable"}'::jsonb;
  begin
    perform public.attara_create_product(actor,delegate,payload,sub,1);
    raise exception 'Accepted an opening count on a variable product';
  exception when invalid_parameter_value then null;
  end;
  saved:=public.attara_create_product(actor,delegate,payload,sub,0);
  assert exists(select 1 from public.products where id=saved and default_warehouse_id=dhaka and product_type='variable');
  update public.warehouses set name='Dhaka Warehouse' where id=other;
  assert public.attara_dhaka_warehouse() is null, 'Ambiguous warehouse should disable stock changes';
end $$;
rollback;
