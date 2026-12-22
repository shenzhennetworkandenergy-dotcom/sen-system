-- Run only against a migrated local Supabase database.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select set_config('request.jwt.claim.role','service_role',true);
select plan(1);
do $$
declare
  actor uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  staff uuid := gen_random_uuid();
  warehouse uuid := gen_random_uuid();
  product uuid := gen_random_uuid();
  details jsonb := '{"company_name":"First Company","full_name":"First Contact","phone":"01230000000","email":"billing@example.test","address_line":"First Street"}';
  private_details jsonb := '{"full_name":"Personal buyer","address_line":"Private Street"}';
  shipping jsonb := '{"recipient_name":"Another recipient","address_line_1":"Delivery Lane","phone":"01230000001","city":"Dhaka","country_code":"BD"}';
  items jsonb;
  personal_sale uuid;
  company_sale uuid;
  invoice uuid;
  payment uuid;
  later_payment uuid;
  snapshot_before jsonb;
  receipt_before jsonb;
  ts timestamptz;
begin
  insert into auth.users(id,role,aud,email,raw_user_meta_data)
  values (actor,'authenticated','authenticated',actor::text||'@example.test','{"full_name":"Admin"}'),
         (staff,'authenticated','authenticated',staff::text||'@example.test','{"company_name":"  Example Company  ","full_name":"Staff"}'),
         (buyer,'authenticated','authenticated',buyer::text||'@example.test','{"company_name":"   ","full_name":"Individual"}');
  update public.profiles set role='admin',status='active' where id=actor;
  update public.profiles set role='employee',status='active' where id=staff;
  update public.profiles set role='customer',status='active' where id=buyer returning updated_at into ts;
  if (select customer_type from public.profiles where id=buyer) is distinct from 'individual'
      or (select customer_type from public.profiles where id=staff) is distinct from 'company' then
    raise exception 'Company name did not determine type';
  end if;
  if has_table_privilege('authenticated','public.customer_billing_identities','UPDATE')
     or has_table_privilege('anon','public.sale_receipt_billing','SELECT')
     or has_function_privilege('authenticated','public.admin_save_billing_identity(uuid,uuid,text,bigint,timestamptz,jsonb,jsonb)','EXECUTE') then
    raise exception 'Direct billing access allowed';
  end if;
  begin
    perform public.admin_save_billing_identity(staff,buyer,'customer',0,ts,details,private_details);
    raise exception 'Employee edited a billing identity';
  exception when others then
    if sqlerrm <> 'Administrator required' then raise; end if;
  end;
  perform public.admin_save_billing_identity(actor,buyer,'customer',0,ts,details,private_details);
  if not exists(select from public.profiles where id=buyer and role='customer' and customer_type='company'
       and email=buyer::text||'@example.test' and full_name='First Contact') then
    raise exception 'Account identity or customer type error';
  end if;
  insert into public.warehouses(id,code,name,country_code,country_name,address)
    values(warehouse,'BILLTEST','Billing Test','BD','Bangladesh','Test Lane');
  insert into public.products(id,name,slug,sku,model_number,product_type,status,regular_price,sale_price,currency,manage_stock,serial_tracking_required,default_warehouse_id,created_by,updated_by)
    values(product,'Billing Test','billing-test','BILL-TEST','BILL','simple','active',900,900,'BDT',true,false,warehouse,actor,actor);
  items:=jsonb_build_array(jsonb_build_object('product_id',product,'warehouse_id',warehouse,'quantity',1,'unit_price',900));
  personal_sale:=public.create_minimal_sale(actor,buyer,null,shipping,null,null,warehouse,'direct_office',null,0,0,0,0,null,null,items,'[]',true);
  company_sale:=public.create_minimal_sale(actor,buyer,null,shipping,null,null,warehouse,'direct_office',null,0,0,0,0,null,null,items,'[]');
  if (select billing_identity_snapshot->>'full_name' from public.sales_orders where id=personal_sale) is distinct from 'Personal buyer'
      or (select billing_identity_snapshot->>'company_name' from public.sales_orders where id=company_sale) is distinct from 'First Company' then
    raise exception 'Wrong billing choice or personal preference leaked to the next sale';
  end if;
  invoice:=public.generate_sale_document(actor,company_sale,'invoice');
  select snapshot into strict snapshot_before from public.sale_documents where id=invoice;
  if snapshot_before#>>'{billing_identity,address,address_line_1}' is distinct from 'First Street' or
     snapshot_before#>>'{order,shipping_address_snapshot,address_line_1}' is distinct from 'Delivery Lane' then
    raise exception 'Different delivery address was lost';
  end if;
  insert into public.sale_payments(order_id,amount,method,received_by) values(company_sale,300,'cash',actor) returning id into payment;
  select snapshot into strict receipt_before from public.sale_receipt_billing where payment_id=payment;
  details:=details||'{"address_line":"Next Street","full_name":"New Contact","company_name":"Second Company"}'::jsonb;
  select updated_at into ts from public.profiles where id=buyer;
  perform public.admin_save_billing_identity(actor,buyer,'customer',1,ts,details,private_details);
  begin
    perform public.admin_save_billing_identity(actor,buyer,'customer',1,ts,details,null);
    raise exception 'Stale update allowed';
  exception when others then
    if sqlerrm not like 'Profile changed%' then raise; end if;
  end;
  insert into public.sale_payments(order_id,amount,method,received_by) values(company_sale,300,'cash',actor) returning id into later_payment;
  if (select snapshot from public.sale_documents where id=invoice) is distinct from snapshot_before
    or (select snapshot from public.sale_receipt_billing where payment_id=payment) is distinct from receipt_before
    or (select snapshot#>>'{address,address_line_1}' from public.sale_receipt_billing where payment_id=later_payment) is distinct from 'Next Street'
    or (select snapshot->>'full_name' from public.sale_receipt_billing where payment_id=later_payment) is distinct from 'New Contact' then
    raise exception 'Receipt or invoice did not preserve identity at issue';
  end if;
  -- Disabling the option does not turn a previous personal purchase into a business receipt.
  select updated_at into ts from public.profiles where id=buyer;
  perform public.admin_save_billing_identity(actor,buyer,'customer',2,ts,details,null);
  insert into public.sale_payments(order_id,amount,method,received_by) values(personal_sale,50,'cash',actor) returning id into later_payment;
  if (select snapshot->>'full_name' from public.sale_receipt_billing where payment_id=later_payment) is distinct from 'Personal buyer'
    or (select snapshot->>'company_name' from public.sale_receipt_billing where payment_id=later_payment) is not null then
    raise exception 'Retired personal billing was replaced by the company';
  end if;
  begin
    perform public.create_minimal_sale(actor,buyer,null,shipping,null,null,warehouse,'direct_office',null,0,0,0,0,null,null,items,'[]',true);
    raise exception 'Created a new sale with a retired personal identity';
  exception when others then
    if sqlerrm <> 'Personal billing is unavailable for this customer' then raise; end if;
  end;
  select updated_at into ts from public.profiles where id=buyer;
  perform public.admin_save_billing_identity(actor,buyer,'customer',3,ts,private_details,null);
  if not exists(select from public.profiles where id=buyer and customer_type='individual' and company_name is null)
     or (select snapshot from public.sale_documents where id=invoice) is distinct from snapshot_before then
    raise exception 'Company to individual change broke issued documents';
  end if;
end $$;
select pass('Company and personal billing, permissions, delivery and history');
select * from finish();
rollback;
