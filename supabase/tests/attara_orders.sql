-- Disposable local Al Attara review database only. No network or gateway calls.
begin;
set local request.jwt.claim.role = 'service_role';
do $$
declare
  uid uuid; pid uuid; aid uuid; wid uuid; oid uuid; op uuid := gen_random_uuid(); prior uuid[]; applicant uuid;
begin
  select id into strict uid from public.profiles where email like '%@alattara.test' and role='customer';
  select id into strict applicant from public.profiles where email like '%@alattara.test' and role='admin';
  select id into strict pid from public.products where slug='al-attara-combo-pack-01-5-15-ml';
  select id into strict wid from public.warehouses where name='Dhaka Warehouse';
  update public.inventory_balances set on_hand=3 where warehouse_id=wid and product_id=pid and on_hand=0;
  if not found then raise exception 'Stock fixture not empty'; end if;
  update public.payment_gateways set enabled=true where code='eps' and test_mode;
  select array_agg(id order by id) into prior from public.shopping_carts where status='active' and profile_id=uid;
  aid:=public.attara_default_shipping(uid,null,'Test Recipient','01700000001','Test Road','Nilphamari','Domar');
  begin
    perform public.attara_default_shipping(applicant,aid,null,null,null,null,null);
    raise exception 'Foreign address accepted';
  exception when raise_exception then
    if SQLERRM <> 'Unknown shipping address' then raise; end if;
  end;
  oid:=public.customer_checkout_product_eps(uid,aid,'shopper@alattara.test','01700000001',op,repeat('1',64),2700,pid,null,2,null);
  if not exists(select from public.sales_orders where id=oid and total_amount=2700 and shipping_address_snapshot->>'address_line_2'='Domar' and shipping_address_snapshot->>'recipient_name'='Test Recipient') then raise exception 'incorrect order'; end if;
  if public.customer_checkout_product_eps(uid,aid,'shopper@alattara.test','01700000001',op,repeat('1',64),2700,pid,null,2,null) is distinct from oid then raise exception 'duplicate'; end if;
  if not exists(select from public.inventory_balances where product_id=pid and warehouse_id=wid and reserved=2 and available=1) then raise exception 'stock reservation'; end if;
  if prior is distinct from (select array_agg(id order by id) from public.shopping_carts where status='active' and profile_id=uid) then raise exception 'cart changed'; end if;
  -- A sandbox callback and a normal SEN sale must never create a brand credit.
  begin
    insert into public.sales_order_items
      select (jsonb_populate_record(null::public.sales_order_items,to_jsonb(i)||jsonb_build_object(
        'id',gen_random_uuid(),'product_id',(select id from public.products
          where not public.is_attara_fragrance(brand_id,business_category_id) limit 1)
      ))).* from public.sales_order_items i where order_id=oid;
    if public.attara_checkout_items(oid) is not null then raise exception 'Mixed cart accepted'; end if;
    raise sqlstate 'ZX001';
  exception when sqlstate 'ZX001' then null; end;
  begin
    op:=(public.begin_eps_payment(oid,uid,'1234567890123456788')->'attempt'->>'id')::uuid;
    if public.apply_eps_verification(op,'1234567890123456788',2700,'success','test','local',applicant)<>'sandbox_paid'
      or exists(select from public.attara_receipts where order_id=oid) then raise exception 'Sandbox credited'; end if;
    raise sqlstate 'ZX001';
  exception when sqlstate 'ZX001' then null; end;
  begin
    update public.products set brand_id=(select id from public.brands where name='Dell' limit 1) where id=pid;
    if public.attara_checkout_items(oid) is not null then raise exception 'Other brand entered scope'; end if;
    delete from public.attara_checkouts where order_id=oid;
  update public.payment_gateways set test_mode=false where code='eps';
  op:=(public.begin_eps_payment(oid,uid,'1234567890123456789')->'attempt'->>'id')::uuid;
  if public.apply_eps_verification(op,'1234567890123456789',2700,'success','local-test-001','local',applicant)<>'paid' then raise exception 'payment failed'; end if;
    if exists(select from public.attara_order_book where order_id=oid)
      or not exists(select from public.eps_payment_attempts where id=op and journal_entry_id is not null) then
      raise exception 'Normal SEN sale lost its journal or leaked to brand';
    end if;
    raise sqlstate 'ZX001';
  exception when sqlstate 'ZX001' then null; end;
  raise notice 'PASS: test payment excluded and standard SEN journal unchanged.';
  begin
    update public.sales_orders set shipping_amount=17,total_amount=2717 where id=oid;
    update public.payment_gateways set test_mode=false where code='eps';
    op:=(public.begin_eps_payment(oid,uid,'1234567890123456787')->'attempt'->>'id')::uuid;
    perform public.apply_eps_verification(op,'1234567890123456787',2717,'success','local-test-shipping','local',applicant);
    if not exists(select from public.attara_receipts where order_id=oid and gross=2717 and fee=108.14 and net=2608.86)
      then raise exception 'Fee must include shipping and round per payment'; end if;
    raise sqlstate 'ZX001';
  exception when sqlstate 'ZX001' then null; end;
  update public.payment_gateways set test_mode=false where code='eps';
  op:=(public.begin_eps_payment(oid,uid,'1234567890123456789')->'attempt'->>'id')::uuid;
  if public.apply_eps_verification(op,'1234567890123456789',2700,'success','local-test-001','local',applicant)<>'paid' then raise exception 'payment failed'; end if;
  declare
    editor uuid; rid uuid; other uuid:=gen_random_uuid();
  begin
    select id into strict editor from public.attara_editors where owner_id=applicant;
    begin
      update public.products set brand_id=(select id from public.brands where name='Dell' limit 1) where id=pid;
      if not exists(select from public.attara_order_book where order_id=oid) then raise exception 'Existing payment lost after catalogue change'; end if;
      update public.sales_order_items set line_total=line_total+1 where order_id=oid;
      if exists(select from public.attara_order_book where order_id=oid) then raise exception 'Changed order still visible'; end if;
      raise sqlstate 'ZX001';
    exception when sqlstate 'ZX001' then null; end;
    if public.apply_eps_verification(op,'1234567890123456789',2700,'success','local-test-001','local',applicant)<>'paid'
      or (select count(*) from public.sale_documents where order_id=oid and document_type in ('invoice','delivery_challan'))<>2
      or (select count(*) from public.sale_payments where order_id=oid)<>1
      or not exists(select from public.attara_receipts where order_id=oid and gross=2700 and fee=107.46 and net=2592.54 and not legacy)
      or exists(select from public.journal_entries j join public.sale_payments p on p.id=j.reference_id where p.order_id=oid)
      or exists(select from public.cashbook_entries c join public.sale_payments p on p.id=c.sale_payment_id where p.order_id=oid)
    then raise exception 'Ledger separation or document idempotency failed'; end if;
    if has_table_privilege('authenticated','public.attara_order_book','select')
      or has_function_privilege('anon','public.attara_orders_page(text,text,integer)','execute')
      or has_function_privilege('authenticated','public.attara_order_action(uuid,uuid,uuid,text,uuid,text,text,text,text,text)','execute')
    then raise exception 'Private panel accessible'; end if;
    begin
      perform public.attara_order_action(applicant,editor,oid,'courier',null,null,'TESTAA001','t','123456');
      raise exception 'Dispatch before release';
    exception when invalid_parameter_value then null; end;
    begin
      perform public.attara_order_action(applicant,editor,other,'request');
      raise exception 'Unrelated order accepted';
    exception when insufficient_privilege then null; end;
    perform public.attara_order_action(applicant,editor,oid,'request');
    select id into strict rid from public.attara_withdrawals where order_id=oid;
    begin
      perform public.attara_order_action(applicant,editor,oid,'request');
      raise exception 'Double request';
    exception when invalid_parameter_value then null; end;
    begin
      perform public.attara_order_action(applicant,editor,oid,'approve',rid);
      raise exception 'Editor approved own request';
    exception when insufficient_privilege then null; end;
    begin
      perform public.attara_order_action(applicant,null,oid,'paid',rid,'too early');
      raise exception 'Payment before approval';
    exception when invalid_parameter_value then null; end;
    perform public.attara_order_action(applicant,null,oid,'reject',rid,'Missing reference');
    perform public.attara_order_action(applicant,editor,oid,'request',rid);
    select id into strict rid from public.attara_withdrawals where order_id=oid and state='pending';
    perform public.attara_order_action(applicant,null,oid,'approve',rid);
    if (select sum(amount) from public.attara_cashbook where order_id=oid) <>2592.54 then raise exception 'Premature payout'; end if;
    begin
      perform public.attara_order_action(applicant,null,oid,'paid',rid,' ');
      raise exception 'Missing transfer reference';
    exception when invalid_parameter_value then null; end;
    begin
      update public.sales_orders set refunded_amount=1 where id=oid;
      perform public.attara_order_action(applicant,null,oid,'paid',rid,'refund');
      raise exception 'Refunded order paid';
    exception when invalid_parameter_value then null; end;
    perform public.attara_order_action(applicant,null,oid,'paid',rid,'LOCAL-ONLY-01');
    begin
      perform public.attara_order_action(applicant,null,oid,'paid',rid,'LOCAL-ONLY-02');
      raise exception 'Repeated payout';
    exception when invalid_parameter_value then null; end;
    if (select sum(amount) from public.attara_cashbook where order_id=oid)<>0 then raise exception 'Incorrect payout'; end if;
    raise notice 'PASS: documents, EPS retry, permissions, cashbooks, fee, rejection, approval, holds and single recorded payout.';
  end;
  declare
    employee_id uuid:=gen_random_uuid();
    job public.eps_paid_fulfilments%rowtype;
    item_key uuid;
  begin
    insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data,created_at,updated_at)
      values(employee_id,'attara.stock.fixture@sen.test','{"full_name":"Test stock officer"}','{}',now(),now());
    update public.profiles set role='employee',status='active',full_name='Test stock officer' where id=employee_id;
    insert into public.profile_warehouse_assignments(profile_id,warehouse_id,is_primary,assigned_by)
      values(employee_id,wid,false,applicant);
    insert into public.profile_permission_overrides(profile_id,permission_id,effect,assigned_by)
      select employee_id,id,'allow',applicant from public.permissions where key='inventory.release_sales_stock'
      on conflict (profile_id,permission_id) do update set effect='allow',is_active=true;
    perform public.process_eps_paid_fulfilments();
    select * into strict job from public.eps_paid_fulfilments where order_id=oid;
    if job.stock_out_request_id is null then raise exception 'Job failed: %',job.last_error; end if;
    select id into strict item_key from public.sales_stock_out_request_items where request_id=job.stock_out_request_id;
    perform public.confirm_sales_stock_out(employee_id,job.stock_out_request_id,gen_random_uuid(),
      jsonb_build_object('request_version',1,'items',jsonb_build_array(jsonb_build_object(
        'request_item_id',item_key,'quantity',2,'serial_ids','[]'::jsonb
      ))));
  end;
  perform public.attara_order_action(applicant,(select id from public.attara_editors where owner_id=applicant),oid,'courier',null,null,'TESTAA001','t','123456');
  perform public.attara_order_action(applicant,(select id from public.attara_editors where owner_id=applicant),oid,'courier',null,'Dhaka',null,null,null,'in_transit');
  if (select stage from public.attara_order_book where order_id=oid) is distinct from 'in_transit'
    or (select count(*) from public.sale_documents where order_id=oid)<>2 then raise exception 'Dispatch failed'; end if;
  raise notice 'PASS: stock release, challan reuse and Steadfast timeline.';
  insert into public.steadfast_tracking_cache(order_id,tracking_code,consignment_id,checked_at,status_checked_at,delivery_status,history)
    values(oid,'TESTAA001','123456',clock_timestamp(),clock_timestamp(),'cancelled_return_received','[]'::jsonb);
  if not exists(select from public.attara_order_book where order_id=oid and stage='returned' and not valid)
    then raise exception 'Steadfast return missing from balance checks'; end if;
  raise notice 'PASS: recipient & thana retained, foreign address blocked, BDT 2700, 2 reserved in Dhaka once, active cart unchanged.';
end;
$$;
rollback;
