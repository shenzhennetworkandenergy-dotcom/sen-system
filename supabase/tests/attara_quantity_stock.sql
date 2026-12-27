-- Run only against the local Al Attara review database with the original packs.
begin;
set local request.jwt.claim.role = 'service_role';
set local role service_role;
do $$
declare
  actor uuid;
  delegate uuid;
  wh uuid:=public.attara_dhaka_warehouse();
  supplier uuid:=gen_random_uuid();
  perfume public.products%rowtype;
  other public.products%rowtype;
  item public.products%rowtype;
  revision timestamptz;
  checked_items int:=0;
  po uuid;
  line_id uuid;
  generated int;
begin
  select owner_id,id into strict actor,delegate from public.attara_editors where email='editor@alattara.test';
  select * into strict perfume from public.products where sku='SEN-AL-ATTARA-COMBO-PACK-01-5-15-ML';
  select * into strict other from public.products where status='active' and serial_tracking_required
    and product_type='simple' and business_category_id<>perfume.business_category_id limit 1;
  assert not public.is_attara_fragrance(other.brand_id,perfume.business_category_id);
  assert not public.is_attara_fragrance(perfume.brand_id,other.business_category_id);

  if wh is null then
    insert into public.warehouses(code,name,country_code,country_name)
      values('SEN-DHAKA-BD','Dhaka Warehouse','BD','Bangladesh') returning id into wh;
  end if;
  -- Simulate a central import that still requests per-unit tracking for a new fragrance.
  insert into public.products(name,slug,sku,brand_id,business_category_id,model_number,status,serial_tracking_required)
  select 'Quantity fixture '||n,'quantity-fixture-'||n,'QA-ATTARA-'||n,perfume.brand_id,
    perfume.business_category_id,'QA-ATTARA-'||n,'active',true from generate_series(1,6) n;
  update public.products set serial_tracking_required=true where id=perfume.id;
  for item in select * from public.products where brand_id=perfume.brand_id
    and business_category_id=perfume.business_category_id and status='active' loop
    assert not item.serial_tracking_required and item.manage_stock and not item.batch_tracking_enabled;
    insert into public.inventory_balances(product_id,warehouse_id) values(item.id,wh) on conflict do nothing;
    update public.inventory_balances set on_hand=4,reserved=2,damaged=1,unavailable=1
      where product_id=item.id and warehouse_id=wh and location_id is null and variation_id is null;
    perform public.attara_edit_product(actor,delegate,item.id,item.updated_at,item.name,
      item.regular_price,item.sale_price,'{}',wh,0,5);
    assert exists(select 1 from public.inventory_balances where product_id=item.id and warehouse_id=wh
      and on_hand=9 and reserved=2 and available=5);
    select updated_at into strict revision from public.products where id=item.id and stock_status='in_stock';
    perform public.attara_edit_product(actor,delegate,item.id,revision,item.name,
      item.regular_price,item.sale_price,'{}',wh,5,0);
    assert exists(select 1 from public.inventory_balances where product_id=item.id and warehouse_id=wh
      and on_hand=4 and reserved=2 and damaged=1 and unavailable=1 and available=0);
    checked_items:=checked_items+1;
  end loop;
  assert checked_items>=33;
  assert not exists(select 1 from public.serial_numbers where warehouse_id=wh);
  raise notice 'Stock increased and decreased for % fragrances',checked_items;

  -- Mixed purchase orders keep automatic codes for other businesses.
  insert into public.suppliers(id,code,name,country_code,country_name)
    values(supplier,'QA-ATTARA','Quantity test','BD','Bangladesh');
  po:=public.create_purchase_order(actor,supplier,wh,'BDT',current_date,null,null,0,0,0,0,0,null,null,
    jsonb_build_array(jsonb_build_object('product_id',perfume.id,'quantity',3,'unit_cost',10),
                      jsonb_build_object('product_id',other.id,'quantity',2,'unit_cost',10)));
  perform public.transition_purchase_order(actor,po,'submit',null);
  perform public.transition_purchase_order(actor,po,'approve',null);
  generated:=public.confirm_purchase_order_and_generate_serials(actor,po);
  assert generated=2;
  select id into strict line_id from public.purchase_order_items where purchase_order_id=po and product_id=perfume.id;
  assert not exists(select 1 from public.serial_numbers where purchase_order_item_id=line_id);
  assert (select count(*) from public.serial_numbers s join public.purchase_order_items i on i.id=s.purchase_order_item_id
    where i.purchase_order_id=po and s.product_id=other.id and s.status='expected')=2;
  -- Pre-change purchase codes must not turn into available codes upon receipt.
  insert into public.serial_numbers(product_id,purchase_order_item_id,sen_serial,barcode_value,status)
    values(perfume.id,line_id,'QA-ATTARA-OLD','QA-ATTARA-OLD','expected');
  perform public.receive_purchase_order(actor,po,current_date,null,null,null,
    jsonb_build_array(jsonb_build_object('purchase_order_item_id',line_id,'quantity',3)));
  assert exists(select 1 from public.serial_numbers where purchase_order_item_id=line_id and status='expected');
  assert exists(select 1 from public.inventory_balances where warehouse_id=wh and product_id=perfume.id and available=3);
  assert (select serial_tracking_required from public.products where id=other.id);
end $$;
rollback;
