-- Local acceptance test with the same @sen.test accounts as eps_paid_fulfilment.sql.
begin;
set local request.jwt.claim.role = 'service_role';
do $$
declare
  buyer uuid;
  manager uuid;
  worker uuid;
  wh uuid := gen_random_uuid();
  product uuid := gen_random_uuid();
  sale uuid;
  job public.delivery_work%rowtype;
  booking uuid;
  parcel jsonb;
  stock_line uuid;
  original_challan uuid;
  addr jsonb := '{"recipient_name":"SEN Demo Recipient","phone":"01700000001","address_line_1":"24 Demo Road","city":"Dhaka","country_code":"BD"}';
  lines jsonb;
begin
  select id into strict buyer from public.profiles where email='fulfilment.buyer@sen.test' and role='customer';
  select id into strict manager from public.profiles where email='fulfilment.admin@sen.test' and role='admin';
  select id into strict worker from public.profiles where email='fulfilment.employee@sen.test' and role='employee';
  insert into public.warehouses(id,code,name,country_code,country_name) values (wh,'WORK-'||wh,'SEN Demo Warehouse','BD','Bangladesh');
  insert into public.products(id,name,slug,sku,status,currency,regular_price,default_warehouse_id,business_category_id)
  values(product,'Gigabit switch','sales-demo-'||product,'GS-08-'||product,'active','BDT',850,wh,
    (select id from public.business_categories order by id limit 1));
  insert into public.inventory_balances(product_id,warehouse_id,on_hand) values(product,wh,10);
  lines := jsonb_build_array(jsonb_build_object('product_id',product,'warehouse_id',wh,'quantity',2,'unit_price',850));
  sale := public.create_minimal_sale(manager,buyer,null,addr,null,null,wh,'direct_office',null,0,0,0,0,null,null,lines,'[]');
  begin
    perform public.confirm_sale_for_delivery(worker,sale,false);
    raise exception 'Unauthorized employee reserved stock';
  exception when others then if sqlerrm <> 'Permission denied' then raise; end if; end;
  if public.confirm_sale_for_delivery(manager,sale,false) <> 'waiting' then raise exception 'No employee in warehouse'; end if;
  insert into public.profile_warehouse_assignments(profile_id,warehouse_id,is_primary,assigned_by) values(worker,wh,false,manager);
  insert into public.profile_permission_overrides(profile_id,permission_id,effect,assigned_by)
  select worker,id,'allow',manager from public.permissions where key in ('sales.reserve_stock','inventory.release_sales_stock')
  on conflict(profile_id,permission_id) do update set effect='allow',is_active=true;
  if public.confirm_sale_for_delivery(manager,sale,true) <> 'assigned' then raise exception 'Retry failed'; end if;
  select * into strict job from public.delivery_work where order_id=sale;
  perform public.cancel_sales_order(manager,sale,'Review cancellation');
  if exists(select from public.work_scheduler_assignments where id=job.assignment_id and status='PENDING')
     or exists(select from public.delivery_work where order_id=sale) then raise exception 'Cancelled task still open'; end if;

  sale := public.create_minimal_sale(manager,buyer,null,addr,null,null,wh,'phone',null,0,0,0,0,null,null,lines,'[]');
  if public.confirm_sale_for_delivery(worker,sale,false) <> 'assigned' then raise exception 'Employee confirmation failed'; end if;
  select * into strict job from public.delivery_work where order_id=sale;
  if job.effective_profile_id<>worker or job.source<>'sales' or job.request_id is not null or job.payment_status<>'unpaid'
    or not exists(select from public.work_scheduler_items i join public.work_scheduler_assignments t on t.work_item_id=i.id
      where t.id=job.assignment_id and t.status='PENDING' and i.work_type='PRODUCT_DELIVERY' and i.customer_name_snapshot='SEN Demo Recipient')
  then raise exception 'Missing immediate delivery'; end if;
  if not exists (select from public.delivery_schedule where assignment_id=job.assignment_id
    and effective_profile_id=worker and destination->>'city'='Dhaka'
    and items #>> '{0,name}'='Gigabit switch' and (items #>> '{0,quantity}')::numeric=2)
    or has_table_privilege('authenticated','public.delivery_schedule','select')
    then raise exception 'Missing or exposed delivery summary'; end if;
  begin
    perform public.confirm_sale_for_delivery(worker,sale,false);
    raise exception 'Duplicate confirmation accepted';
  exception when others then if sqlerrm not like 'Only draft%' then raise; end if; end;
  if (select reserved from public.inventory_balances where product_id=product)<>2 then raise exception 'Double reservation'; end if;
  perform public.mark_delivery_packed(worker,job.assignment_id);
  begin
    perform public.record_order_courier_update(worker,sale,job.assignment_id,'MANUAL123','t',null,null,null);
    raise exception 'Early handoff';
  exception when insufficient_privilege then null; end;
  perform public.finalize_sale_invoice(manager,sale,gen_random_uuid(),0);
  select * into strict job from public.delivery_work where order_id=sale;
  if job.challan_id is not null or job.courier_packed_at is null or job.request_id is null then raise exception 'Premature challan or missing Stock Out'; end if;
  select id into strict stock_line from public.sales_stock_out_request_items where request_id=job.request_id;
  begin
    original_challan := public.generate_sale_document(manager,sale,'delivery_challan');
    perform public.confirm_sales_stock_out(worker,job.request_id,gen_random_uuid(),jsonb_build_object('request_version',1,
      'items',jsonb_build_array(jsonb_build_object('request_item_id',stock_line,'quantity',2,'serial_ids','[]'::jsonb))));
    if (select challan_id from public.delivery_work where order_id=sale) is distinct from original_challan
      then raise exception 'Existing challan replaced'; end if;
    raise exception using errcode='Z0001';
  exception when sqlstate 'Z0001' then null; end;
  perform public.confirm_sales_stock_out(worker,job.request_id,gen_random_uuid(),jsonb_build_object('request_version',1,
    'items',jsonb_build_array(jsonb_build_object('request_item_id',stock_line,'quantity',1,'serial_ids','[]'::jsonb))));
  if not exists (select from public.delivery_work where order_id=sale and challan_id is null
    and task_status='PENDING' and request_status='partially_released') then raise exception 'Partial release closed delivery'; end if;
  perform public.confirm_sales_stock_out(worker,job.request_id,gen_random_uuid(),jsonb_build_object('request_version',2,
    'items',jsonb_build_array(jsonb_build_object('request_item_id',stock_line,'quantity',1,'serial_ids','[]'::jsonb))));
  select * into strict job from public.delivery_work where order_id=sale;
  if job.task_status <> 'PENDING' or not exists (
    select from public.sale_documents where id=job.challan_id and document_type='delivery_challan'
      and status='generated' and snapshot #>> '{order,shipping_address_snapshot,city}'='Dhaka'
      and snapshot #>> '{items,0,product_name_snapshot}'='Gigabit switch'
      and (snapshot #>> '{items,0,quantity}')::numeric=2 and generated_by=worker
  ) then raise exception 'Missing automatic challan or incorrect contents'; end if;
  perform public.ensure_released_sale_challan(job.request_id);
  if (select count(*) from public.sale_documents where order_id=sale and document_type='delivery_challan')<>1
    then raise exception 'Duplicate release challan'; end if;
  if public.steadfast_parcel_details(worker,job.assignment_id) is not null then raise exception 'Unpaid sale treated as prepaid'; end if;
  begin
    perform public.record_order_courier_update(worker,sale,job.assignment_id,'MANUAL123','t',null,null,null);
    if not exists(select from public.order_courier_deliveries where order_id=sale) then raise exception 'Manual handoff failed'; end if;
    if not exists(select from public.work_scheduler_assignments where id=job.assignment_id and status='COMPLETED' and reported_at is not null)
      then raise exception 'Manual handoff did not complete the assignment'; end if;
    raise exception using errcode='Z0001';
  exception when sqlstate 'Z0001' then null; end;
  update public.sales_orders set payment_status='paid',paid_amount=total_amount where id=sale;
  parcel := public.steadfast_parcel_details(worker,job.assignment_id);
  if parcel is null or parcel->>'orderId'<>sale::text or public.steadfast_parcel_details(buyer,job.assignment_id) is not null
    then raise exception 'Incorrect assignment access'; end if;
  booking := public.reserve_steadfast_parcel(worker,job.assignment_id,sale,parcel,0.5,true);
  perform public.finish_steadfast_parcel(sale,booking,'987654123','DEMO123456','t');
  if not exists(select from public.delivery_work where order_id=sale and task_status='PENDING') then raise exception 'Booking closed task before handoff'; end if;
  perform public.record_order_courier_update(worker,sale,job.assignment_id,null,null,null,'handed_off',null);
  if not exists(select from public.order_courier_deliveries where order_id=sale and handed_off_at is not null and is_demo)
    or not exists(select from public.delivery_work where order_id=sale and task_status='COMPLETED')
    or has_function_privilege('service_role','public.ensure_released_sale_challan(uuid)','execute')
    or has_function_privilege('authenticated','public.complete_handed_off_delivery(uuid,timestamptz)','execute')
    or (select on_hand from public.inventory_balances where product_id=product)<>8
    or has_function_privilege('authenticated','public.confirm_sale_for_delivery(uuid,uuid,boolean)','execute')
    or has_table_privilege('anon','public.delivery_work','select') then raise exception 'Delivery gates or release failed'; end if;
  raise notice 'PASS: reserve, assignment, retry, cancellation, permissions, Stock Out, manual and prepaid demo handoff';
end $$;
rollback;
