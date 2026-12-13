-- Runs in the disposable local database seeded with the EPS fulfilment demo accounts.
begin;
set local request.jwt.claim.role = 'service_role';

do $$
declare
  buyer uuid;
  staff uuid;
  outsider uuid;
  warehouse_key uuid;
  category_key uuid;
  serial_product uuid := gen_random_uuid();
  plain_product uuid := gen_random_uuid();
  serial_a uuid := gen_random_uuid();
  serial_b uuid := gen_random_uuid();
  sale_key uuid := gen_random_uuid();
  serial_line uuid := gen_random_uuid();
  plain_line uuid := gen_random_uuid();
  invoice_key uuid := gen_random_uuid();
  first_return uuid := gen_random_uuid();
  final_return uuid := gen_random_uuid();
  refund_key uuid := gen_random_uuid();
  plain_credit_sale uuid := gen_random_uuid();
  credit_line uuid := gen_random_uuid();
  credit_invoice uuid := gen_random_uuid();
  credit_return uuid := gen_random_uuid();
  today date := (now() at time zone 'Asia/Dhaka')::date;
  partial_lines jsonb;
  other_lines jsonb;
  check_amount numeric;
  suffix text := left(sale_key::text,8);
begin
  select id into strict staff from profiles where email='fulfilment.admin@sen.test';
  select id into strict buyer from profiles where email='fulfilment.buyer@sen.test';
  select id into strict outsider from profiles where email='fulfilment.outsider@sen.test';
  select id into category_key from business_categories order by id limit 1;

  insert into app_modules(key,name,is_active,is_implemented)
  values ('accounting','Accounting',true,true) on conflict(key) do nothing;
  insert into permissions(module_id,key,name,action)
  select id,'accounting.manage_cashbook','Manage Quick Cashbook','manage_cashbook' from app_modules where key='accounting'
  on conflict(key) do nothing;
  insert into accounting_accounts(code,name,account_type,currency)
  values ('1010','Cash','asset','BDT'),('1020','Bank','asset','BDT'),('1030','Mobile financial services','asset','BDT')
  on conflict(code) do nothing;
  if not exists(select 1 from cashbook_days where cashbook_owner_id=staff and business_date=today) then
    perform set_cashbook_opening_balance(staff,today,1000);
  end if;

  insert into warehouses(code,name,country_code,country_name)
  values ('RET-DEMO-'||suffix,'Dhaka Returns Demo Warehouse','BD','Bangladesh') returning id into warehouse_key;
  insert into products(id,name,slug,sku,status,currency,regular_price,default_warehouse_id,business_category_id)
  values (serial_product,'Demo Barcode Scanner','return-scanner-'||suffix,'RET-SCAN-'||suffix,'active','BDT',200,warehouse_key,category_key),
    (plain_product,'Demo USB Cable','return-cable-'||suffix,'RET-USB-'||suffix,'active','BDT',100,warehouse_key,category_key);
  insert into inventory_balances(product_id,warehouse_id,on_hand,reserved)
  values (serial_product,warehouse_key,0,0),(plain_product,warehouse_key,3,0);

  insert into sales_orders(id,order_number,customer_profile_id,shipping_address_snapshot,fulfillment_warehouse_id,
    status,subtotal,total_amount,paid_amount,payment_status,created_by,updated_by,confirmed_at)
  values (sale_key,'LOCAL-RETURN-'||suffix,buyer,'{}',warehouse_key,'delivered',800,800,800,'paid',staff,staff,now()),
    (plain_credit_sale,'LOCAL-CREDIT-'||suffix,buyer,'{}',warehouse_key,'delivered',800,800,400,'partially_paid',staff,staff,now());
  insert into sales_order_items(id,order_id,product_id,fulfillment_warehouse_id,quantity,shipped_quantity,delivered_quantity,
    unit_price,line_subtotal,line_total,currency,serial_tracking_required_snapshot,product_name_snapshot,sku_snapshot)
  values (serial_line,sale_key,serial_product,warehouse_key,2,2,2,200,400,400,'BDT',true,'Demo Barcode Scanner','RET-SCAN-'||suffix),
    (plain_line,sale_key,plain_product,warehouse_key,4,4,4,100,400,400,'BDT',false,'Demo USB Cable','RET-USB-'||suffix),
    (credit_line,plain_credit_sale,plain_product,warehouse_key,8,8,8,100,800,800,'BDT',false,'Demo USB Cable','RET-USB-'||suffix);
  insert into serial_numbers(id,manufacturer_serial,sen_serial,product_id,warehouse_id,status)
  values (serial_a,'MFR-RET-A-'||suffix,'SEN-RET-A-'||suffix,serial_product,warehouse_key,'delivered'),
    (serial_b,'MFR-RET-B-'||suffix,'SEN-RET-B-'||suffix,serial_product,warehouse_key,'delivered');
  insert into order_serial_allocations(order_id,order_item_id,serial_number_id,warehouse_id,status,allocated_by)
  values (sale_key,serial_line,serial_a,warehouse_key,'delivered',staff),
    (sale_key,serial_line,serial_b,warehouse_key,'delivered',staff);
  insert into sale_documents(id,order_id,document_number,document_type,snapshot,generated_by)
  select case when sale.id=sale_key then invoice_key else credit_invoice end,sale.id,'INV-'||sale.order_number,'invoice',
    jsonb_build_object('order',to_jsonb(sale),'items',jsonb_agg(to_jsonb(i)),
      'customer',jsonb_build_object('full_name','Local Delivery Recipient','email','fulfilment.buyer@sen.test'),
      'serials','[]'::jsonb,'generated_at',now()),staff
  from sales_orders sale join sales_order_items i on i.order_id=sale.id
  where sale.id in (sale_key,plain_credit_sale) group by sale.id;

  partial_lines := jsonb_build_array(
    jsonb_build_object('order_item_id',serial_line,'quantity',1,'disposition','sellable','serial_ids',jsonb_build_array(serial_a)),
    jsonb_build_object('order_item_id',plain_line,'quantity',1,'disposition','sellable','serial_ids','[]'::jsonb)
  );
  other_lines := jsonb_build_array(
    jsonb_build_object('order_item_id',serial_line,'quantity',1,'disposition','inspection','serial_ids',jsonb_build_array(serial_b)),
    jsonb_build_object('order_item_id',plain_line,'quantity',3,'disposition','sellable','serial_ids','[]'::jsonb)
  );
  begin
    perform receive_sales_return(outsider,sale_key,invoice_key,gen_random_uuid(),'Unauthorized fixture',partial_lines);
    raise exception 'Unauthorized return was accepted';
  exception when raise_exception then
    if sqlerrm<>'Permission denied' then raise; end if;
  end;
  perform receive_sales_return(staff,sale_key,invoice_key,first_return,'Partial demo return',partial_lines);
  perform receive_sales_return(staff,sale_key,invoice_key,first_return,'Partial demo return',partial_lines);
  if (select credit_amount from sales_returns where id=first_return)<>300
    or not exists(select 1 from inventory_balances where product_id=serial_product and on_hand=1 and unavailable=0)
    or not exists(select 1 from inventory_balances where product_id=plain_product and on_hand=4)
    or not exists(select 1 from serial_numbers where id=serial_a and status='available')
    or not exists(select 1 from order_serial_allocations where serial_number_id=serial_a and status='returned')
    or not exists(select 1 from serial_number_history where serial_number_id=serial_a and event_type='customer_return')
  then raise exception 'Partial return, stock and serial traceability diverged'; end if;

  begin
    perform receive_sales_return(staff,sale_key,invoice_key,gen_random_uuid(),'Duplicate demo serial',partial_lines);
    raise exception 'Duplicate serial was accepted';
  exception when raise_exception then
    if sqlerrm<>'Select one eligible original serial for each returned unit' then raise; end if;
  end;
  begin
    perform record_sales_return_refund(staff,first_return,gen_random_uuid(),301,'bank','OVER-CAP',today);
    raise exception 'Refund above credit was accepted';
  exception when raise_exception then
    if sqlerrm not like 'Refund exceeds the amount%' then raise; end if;
  end;
  perform record_sales_return_refund(staff,first_return,refund_key,300,'bank','LOCAL-REFUND-'||suffix,today);
  perform record_sales_return_refund(staff,first_return,refund_key,300,'bank','LOCAL-REFUND-'||suffix,today);
  if not exists(
    select 1 from sales_return_refunds f join cashbook_entries e on e.id=f.cashbook_entry_id
    join journal_lines debit on debit.journal_entry_id=e.journal_entry_id and debit.debit=300
    join journal_lines credit on credit.journal_entry_id=e.journal_entry_id and credit.credit=300
    where f.id=refund_key and e.amount=300 and e.cashbook_owner_id=staff and e.cashbook_scope='PERSONAL'
      and e.transaction_type='expense' and e.payment_method='bank'
  ) or (select refunded from sales_return_totals(sale_key))<>300 then
    raise exception 'Refund was not posted once to the payer cashbook with a balanced journal';
  end if;

  perform receive_sales_return(staff,sale_key,invoice_key,final_return,'All remaining demo products',other_lines);
  if (select credited from sales_return_totals(sale_key))<>800
    or exists(select 1 from sales_return_available_lines(invoice_key) where available_quantity>0)
    or not exists(select 1 from inventory_balances where product_id=serial_product and on_hand=2 and unavailable=1)
    or not exists(select 1 from serial_numbers where id=serial_b and status='quarantined')
  then raise exception 'Full return or inspection hold is incorrect'; end if;

  perform receive_sales_return(staff,plain_credit_sale,credit_invoice,credit_return,'Partially paid demo invoice',
    jsonb_build_array(jsonb_build_object('order_item_id',credit_line,'quantity',3,'disposition','sellable','serial_ids','[]'::jsonb)));
  select outstanding_amount into strict check_amount from customer_receivables_detail_v where source_id=plain_credit_sale;
  if check_amount<>100 then raise exception 'Receivables did not apply the partial return credit'; end if;
  begin
    perform record_sales_return_refund(staff,credit_return,gen_random_uuid(),1,'cash','',today);
    raise exception 'Refund was paid before clearing the unpaid balance';
  exception when raise_exception then
    if sqlerrm not like 'Refund exceeds the amount%' then raise; end if;
  end;
  begin
    insert into sale_payments(order_id,amount,method,received_by) values(plain_credit_sale,101,'cash',staff);
    raise exception 'Overpayment of the adjusted balance was accepted';
  exception when raise_exception then
    if sqlerrm<>'Payment exceeds the Sale balance after Sales Returns' then raise; end if;
  end;
  raise notice 'Sales Return checks passed for % and %',sale_key,plain_credit_sale;
end $$;

rollback;
