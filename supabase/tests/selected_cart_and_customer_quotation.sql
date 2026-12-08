begin;

do $test$
<<fixtures>>
declare
  buyer_id uuid := gen_random_uuid();
  admin_id uuid := gen_random_uuid();
  category_id uuid;
  warehouse_id uuid;
  address_id uuid;
  cart_id uuid;
  first_product uuid := gen_random_uuid();
  second_product uuid := gen_random_uuid();
  third_product uuid := gen_random_uuid();
  first_item uuid;
  third_item uuid;
  order_id uuid;
  quote_id uuid := gen_random_uuid();
  operation_id uuid := gen_random_uuid();
  lines jsonb;
  recovery_status text;
  suffix text := replace(gen_random_uuid()::text,'-','');
begin
  insert into auth.users(id,email) values(buyer_id,buyer_id || '@test.invalid'),(admin_id,admin_id || '@test.invalid');
  insert into public.profiles(id,email,role,status)
  values(buyer_id,buyer_id || '@test.invalid','customer','active'),(admin_id,admin_id || '@test.invalid','admin','active')
  on conflict(id) do update set role=excluded.role,status=excluded.status;
  insert into public.business_categories(name,slug) values('Cart selection test','cart-test-' || suffix) returning id into category_id;
  insert into public.products(id,name,slug,sku,status,currency,regular_price,public_catalogue_visible,business_category_id)
  values(first_product,'First item','first-' || suffix,'F-' || suffix,'active','BDT',250,true,category_id),
        (second_product,'Unselected item','second-' || suffix,'S-' || suffix,'active','BDT',500,true,category_id),
        (third_product,'Third item','third-' || suffix,'T-' || suffix,'active','BDT',750,true,category_id);
  insert into public.warehouses(code,name,country_code,country_name)
  values('CART-' || suffix,'Selection test warehouse','BD','Bangladesh') returning id into warehouse_id;
  -- The middle item has no stock. It cannot affect checkout of the other items.
  insert into public.inventory_balances(product_id,warehouse_id,on_hand,reserved)
  values(first_product,warehouse_id,20,0),(third_product,warehouse_id,20,0);
  insert into public.customer_addresses(profile_id,recipient_name,phone,address_line_1,city,country_code,postal_code)
  values(buyer_id,'Local Test','01712345678','Test road','Dhaka','BD','1200') returning id into address_id;
  insert into public.shopping_carts(profile_id) values(buyer_id) returning id into cart_id;
  insert into public.shopping_cart_items(cart_id,product_id,quantity) values(cart_id,first_product,1) returning id into first_item;
  insert into public.shopping_cart_items(cart_id,product_id,quantity) values(cart_id,second_product,2);
  insert into public.shopping_cart_items(cart_id,product_id,quantity) values(cart_id,third_product,3) returning id into third_item;
  insert into public.payment_gateways(code,name,adapter,enabled,test_mode,secret_env_prefix)
  values('eps','EPS','eps',true,true,'EPS_SANDBOX')
  on conflict (code) do update set enabled=true,test_mode=true;
  update public.payment_gateways set enabled=false where adapter='manual';

  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',buyer_id)::text,true);
  begin
    perform public.customer_checkout_cart(buyer_id,address_id,null);
    raise exception 'Legacy COD checkout remained enabled';
  exception when raise_exception then
    if sqlerrm<>'Cash on delivery payment is temporarily unavailable' then raise; end if;
  end;
  begin
    perform public.customer_checkout_selected_cart_cod(buyer_id,address_id,null,'checkout@test.invalid','01712345678',250,array[first_item]);
    raise exception 'Selected COD checkout remained enabled';
  exception when raise_exception then
    if sqlerrm<>'Cash on delivery payment is temporarily unavailable' then raise; end if;
  end;

  perform set_config('request.jwt.claims','{"role":"service_role"}',true);
  begin
    perform public.customer_checkout_selected_cart_eps(buyer_id,address_id,null,'checkout@test.invalid','01712345678',
      gen_random_uuid(),repeat('a',64),250,array[first_item,gen_random_uuid()]);
    raise exception 'An invalid cart selection was accepted';
  exception when raise_exception then
    if sqlerrm<>'Your cart has changed. Select the items again' then raise; end if;
  end;

  order_id := public.customer_checkout_selected_cart_eps(buyer_id,address_id,null,'checkout@test.invalid','01712345678',
    operation_id,repeat('b',64),2500,array[first_item,third_item]);
  if public.customer_checkout_selected_cart_eps(buyer_id,address_id,null,'checkout@test.invalid','01712345678',
    operation_id,repeat('b',64),2500,array[first_item,third_item]) is distinct from order_id then
    raise exception 'Retry did not keep the original order';
  end if;
  if (select total_amount from public.sales_orders where id=order_id)<>2500
    or (select count(*) from public.sales_order_items i where i.order_id=fixtures.order_id)<>2
    or (select count(*) from public.shopping_cart_items i join public.shopping_carts c on c.id=i.cart_id
      where c.profile_id=buyer_id and c.status='active' and i.product_id=second_product and i.quantity=2)<>1
    or exists(select 1 from public.shopping_cart_items i join public.shopping_carts c on c.id=i.cart_id
      where c.profile_id=buyer_id and c.status='active' and i.product_id in (first_product,third_product)) then
    raise exception 'Selected checkout did not preserve the other cart lines';
  end if;
  recovery_status := public.restore_unpaid_eps_cart(order_id,buyer_id,admin_id);
  if recovery_status<>'restored'
    or (select count(*) from public.shopping_cart_items i join public.shopping_carts c on c.id=i.cart_id
      where c.profile_id=buyer_id and c.status='active')<>3 then
    raise exception 'EPS recovery (%) did not restore the selected items', recovery_status;
  end if;

  lines := jsonb_build_array(
    jsonb_build_object('product_id',first_product,'quantity',2,'expected_price',250,'currency','BDT'),
    jsonb_build_object('product_id',third_product,'quantity',3,'expected_price',750,'currency','BDT')
  );
  perform public.save_customer_catalogue_quotation(buyer_id,quote_id,'My quotation',lines);
  if (select total_amount from public.quotation_requests where id=quote_id and profile_id=buyer_id) is distinct from 2750::numeric
    or (select count(*) from public.quotation_request_items where quotation_id=quote_id)<>2 then
    raise exception 'The saved quotation does not match the customer selection';
  end if;
  begin
    perform public.save_customer_catalogue_quotation(buyer_id,gen_random_uuid(),'Stale quote',
      jsonb_set(lines,'{0,expected_price}','200'));
    raise exception 'A stale catalogue price was accepted';
  exception when raise_exception then
    if sqlerrm not like 'A catalogue price changed.%' then raise; end if;
  end;
end
$test$;

rollback;
