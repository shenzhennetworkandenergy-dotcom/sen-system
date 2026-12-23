-- Run against the disposable local review database with the three @sen.test fixture accounts.
begin;
set local request.jwt.claim.role = 'service_role';

do $$
declare
  buyer uuid;
  receiver uuid;
  warehouse_employee uuid;
  warehouse_key uuid;
  product_key uuid := gen_random_uuid();
  address_key uuid;
  first_order uuid;
  second_order uuid;
  sandbox_order uuid;
  first_attempt uuid;
  second_attempt uuid;
  sandbox_attempt uuid;
  first_invoice uuid;
  first_job public.eps_paid_fulfilments%rowtype;
  second_job public.eps_paid_fulfilments%rowtype;
  request_item uuid;
  processed_count integer;
  previous_enabled boolean;
  previous_mode boolean;
  merchant_base bigint := 900000000000000000 + floor(random()*100000000)::bigint * 10;
begin
  select id into strict buyer from public.profiles where email = 'fulfilment.buyer@sen.test' and role = 'customer';
  select id into strict warehouse_employee from public.profiles where email = 'fulfilment.employee@sen.test' and role = 'employee';
  select id into strict receiver from public.profiles where email = 'fulfilment.admin@sen.test' and role = 'admin';
  select enabled, test_mode into strict previous_enabled, previous_mode from public.payment_gateways where code = 'eps';
  update public.payment_gateways set enabled = true, test_mode = false where code = 'eps';

  insert into public.warehouses(code,name,country_code,country_name)
  values ('EPS-FIFO-' || product_key, 'EPS Checkout Demo Warehouse', 'BD', 'Bangladesh') returning id into warehouse_key;
  insert into public.products(id,name,slug,sku,status,currency,regular_price,public_catalogue_visible,default_warehouse_id,business_category_id)
  values (product_key, 'Demo Network Adapter', 'eps-fifo-test-' || product_key, 'EPS-FIFO-' || product_key, 'active','BDT',120.50,true,
    warehouse_key, (select id from public.business_categories order by id limit 1));
  insert into public.inventory_balances(product_id,warehouse_id,on_hand,reserved)
  values (product_key,warehouse_key,10,0);
  insert into public.customer_addresses(profile_id,recipient_name,phone,address_line_1,city,postal_code,country_code)
  values (buyer,'Local Delivery Recipient','01700000001','17 Demo Road','Dhaka','1200','BD') returning id into address_key;

  first_order := public.customer_checkout_product_eps(
    buyer,address_key,'fulfilment.buyer@sen.test','01700000001',gen_random_uuid(),repeat('a',64),241,
    product_key,null,2,null
  );
  first_attempt := (public.begin_eps_payment(first_order,buyer,(merchant_base+1)::text)->'attempt'->>'id')::uuid;
  if public.apply_eps_verification(first_attempt,(merchant_base+1)::text,241,'success','LOCAL-FIFO-1-' || product_key,'test',receiver) <> 'paid' then
    raise exception 'Order did not reach paid state';
  end if;
  select id into strict first_invoice from public.sale_documents where order_id = first_order and document_type = 'invoice';
  processed_count := public.process_eps_paid_fulfilments();
  if processed_count <> 0 or not exists (
    select 1 from public.eps_paid_fulfilments
    where order_id = first_order and status = 'waiting' and last_error = 'no_eligible_warehouse_employee'
  ) then raise exception 'Missing employee should defer delivery. Queue outcome %',
    (select coalesce(last_error,status) from public.eps_paid_fulfilments where order_id = first_order); end if;

  second_order := public.customer_checkout_product_eps(
    buyer,address_key,'fulfilment.buyer@sen.test','01700000001',gen_random_uuid(),repeat('b',64),241,
    product_key,null,2,null
  );
  second_attempt := (public.begin_eps_payment(second_order,buyer,(merchant_base+2)::text)->'attempt'->>'id')::uuid;
  if public.apply_eps_verification(second_attempt,(merchant_base+2)::text,241,'success','LOCAL-FIFO-2-' || product_key,'test',receiver) <> 'paid' then
    raise exception 'Second order did not reach paid state';
  end if;

  update public.payment_gateways set test_mode = true where code = 'eps';
  sandbox_order := public.customer_checkout_product_eps(
    buyer,address_key,'fulfilment.buyer@sen.test','01700000001',gen_random_uuid(),repeat('c',64),120.50,
    product_key,null,1,null
  );
  sandbox_attempt := (public.begin_eps_payment(sandbox_order,buyer,(merchant_base+3)::text)->'attempt'->>'id')::uuid;
  if public.apply_eps_verification(sandbox_attempt,(merchant_base+3)::text,120.50,'success','LOCAL-FIFO-SANDBOX-' || product_key,'test',receiver) <> 'sandbox_paid'
     or exists (select 1 from public.eps_paid_fulfilments where order_id = sandbox_order) then
    raise exception 'Sandbox payment reached the physical fulfilment queue';
  end if;

  insert into public.profile_warehouse_assignments(profile_id,warehouse_id,is_primary,assigned_by)
  values (warehouse_employee,warehouse_key,false,receiver);
  insert into public.app_modules(key,name,sort_order,is_active,is_implemented)
  values ('inventory','Inventory',20,true,true) on conflict (key) do nothing;
  insert into public.permissions(module_id,key,name,action)
  select id,'inventory.release_sales_stock','Release sales stock','release_sales_stock' from public.app_modules where key = 'inventory'
  on conflict (key) do nothing;
  insert into public.permissions(module_id,key,name,action)
  select id,'sales.create_delivery_challan','Create delivery challan','create_delivery_challan' from public.app_modules where key = 'sales'
  on conflict (key) do nothing;
  insert into public.profile_permission_overrides(profile_id,permission_id,effect,assigned_by)
  select warehouse_employee,id,'allow',receiver from public.permissions where key = 'inventory.release_sales_stock'
  on conflict (profile_id,permission_id) do update set effect = 'allow', is_active = true;

  -- Local fixture timestamps in the same database transaction need separate FIFO positions.
  update public.eps_paid_fulfilments set next_attempt_at = now(), paid_at = paid_at - interval '1 second' where order_id = first_order;
  if public.process_eps_paid_fulfilments() <> 2 then
    raise exception 'Expected two assignments. Queue outcomes %',
      (select string_agg(coalesce(last_error,status), ', ') from public.eps_paid_fulfilments where order_id in (first_order,second_order));
  end if;
  select * into strict first_job from public.eps_paid_fulfilments where order_id = first_order and status = 'assigned';
  select * into strict second_job from public.eps_paid_fulfilments where order_id = second_order and status = 'assigned';

  if first_job.paid_at >= second_job.paid_at or not exists (
    select 1 from public.work_scheduler_assignments task
    join public.work_scheduler_items item on item.id = task.work_item_id
    where task.id = first_job.assignment_id and task.effective_profile_id = warehouse_employee
      and task.occurrence_date = (first_job.paid_at at time zone 'Asia/Dhaka')::date
      and item.customer_name_snapshot = 'Local Delivery Recipient'
      and item.customer_phone_snapshot = '01700000001' and item.customer_address_snapshot like '17 Demo Road%'
  ) then raise exception 'The delivery task is missing its assignment, payment date, FIFO order, or delivery contact'; end if;

  if not exists(select 1 from public.sales_stock_out_requests where id = first_job.stock_out_request_id
     and current_invoice_document_id = first_invoice and remaining_quantity = 2 and status = 'pending_release')
     or not exists(select 1 from public.sale_documents where id = first_job.challan_id and document_type = 'delivery_challan')
     or not exists(select 1 from public.inventory_balances where product_id = product_key and on_hand = 10 and reserved = 5)
  then raise exception 'Invoice, challan, or stock reservation changed unexpectedly'; end if;

  perform public.apply_eps_verification(first_attempt,(merchant_base+1)::text,241,'success','LOCAL-FIFO-1-' || product_key,'test',receiver);
  if public.process_eps_paid_fulfilments() <> 0 or (select count(*) from public.sale_documents
    where order_id = first_order and document_type in ('invoice','delivery_challan')) <> 2
  then raise exception 'Retry duplicated a document or task'; end if;

  select id into strict request_item from public.sales_stock_out_request_items where request_id = first_job.stock_out_request_id;
  begin
    perform public.confirm_sales_stock_out(warehouse_employee,first_job.stock_out_request_id,gen_random_uuid(),
      jsonb_build_object('request_version',1,'items',jsonb_build_array(jsonb_build_object(
        'request_item_id',request_item,'quantity',2,'serial_ids','[]'::jsonb
      ))));
    if not exists(select 1 from public.inventory_balances where product_id = product_key and on_hand = 8 and reserved = 3)
      or not exists(select 1 from public.sales_stock_out_requests where id = first_job.stock_out_request_id and status = 'fully_released')
    then raise exception 'Physical release did not consume the reservation exactly once'; end if;
    if not exists (select from public.delivery_work where order_id=first_order
      and challan_id=first_job.challan_id and task_status='PENDING')
    then raise exception 'Stock release changed the EPS challan or closed work early'; end if;
    perform public.record_order_courier_update(warehouse_employee,first_order,first_job.assignment_id,
      'EPS'||merchant_base::text,'t',null,null,null);
    if not exists (select from public.delivery_work where order_id=first_order
      and challan_id=first_job.challan_id and task_status='COMPLETED')
    then raise exception 'EPS handoff did not close the original assignment'; end if;
    raise exception using errcode = 'Z0001', message = 'Rollback the physical release preview';
  exception when sqlstate 'Z0001' then null;
  end;

  if has_function_privilege('authenticated','public.process_eps_paid_fulfilments()','execute')
    or has_table_privilege('anon','public.eps_paid_fulfilments','select')
  then raise exception 'Public roles can access the fulfilment queue'; end if;
  update public.payment_gateways set enabled = previous_enabled, test_mode = previous_mode where code = 'eps';
  raise notice 'PASS: paid and sandbox separation, FIFO, same-day task, retry, original invoice, delivery details, and one physical release';
end $$;

rollback;
