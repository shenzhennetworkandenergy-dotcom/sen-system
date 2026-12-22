begin;
do $test$
declare
  buyer uuid := gen_random_uuid();
  staff uuid := gen_random_uuid();
  operation uuid := gen_random_uuid();
  category uuid;
  depot uuid;
  original uuid;
  address uuid;
  old_product uuid := gen_random_uuid();
  chosen uuid := gen_random_uuid();
  spare uuid := gen_random_uuid();
  items jsonb;
  link public.whatsapp_cart_links%rowtype;
  sale uuid;
  recipient_number text := '88017' || lpad(floor(random()*100000000)::text,8,'0');
  email_address text := buyer || '@example.test';
begin
  if has_function_privilege('authenticated','public.prepare_whatsapp_cart(uuid,uuid,text,text,uuid,jsonb)','EXECUTE')
    or has_table_privilege('anon','public.whatsapp_cart_links','SELECT') then
    raise exception 'Unexpected public access';
  end if;
  perform set_config('request.jwt.claims','{"role":"service_role"}',true);
  insert into auth.users(id,email,email_confirmed_at)
    values(buyer,email_address,now()),(staff,staff || '@example.test',now());
  insert into public.profiles(id,email,phone,role,status)
    values(buyer,email_address,recipient_number,'customer','active'),(staff,staff || '@example.test',null,'admin','active')
    on conflict(id) do update set role=excluded.role,status=excluded.status,phone=excluded.phone,email=excluded.email;
  insert into public.business_categories(name,slug) values('Order links','order-' || buyer) returning id into category;
  insert into public.products(id,name,slug,sku,status,currency,regular_price,public_catalogue_visible,business_category_id)
    values(old_product,'Previous','old-'||buyer,'O-'||buyer,'active','BDT',123,true,category),
          (chosen,'Adapter','adapter-'||buyer,'A-'||buyer,'active','BDT',3500,true,category),
          (spare,'Cable','cable-'||buyer,'C-'||buyer,'active','BDT',1200,true,category);
  insert into public.warehouses(code,name,country_code,country_name)
    values('ORDER-'||buyer,'Order link test','BD','Bangladesh') returning id into depot;
  insert into public.inventory_balances(product_id,warehouse_id,on_hand,reserved) values(chosen,depot,10,0),(spare,depot,5,0);
  insert into public.customer_addresses(profile_id,recipient_name,phone,address_line_1,city,country_code,postal_code)
    values(buyer,'Test','01712345678','Local test road','Dhaka','BD','1200') returning id into address;
  insert into public.shopping_carts(profile_id) values(buyer) returning id into original;
  insert into public.shopping_cart_items(cart_id,product_id,quantity) values(original,old_product,3),(original,chosen,2);
  insert into public.payment_gateways(code,name,adapter,enabled,test_mode,secret_env_prefix)
    values('eps','EPS','eps',true,true,'EPS_SANDBOX') on conflict(code) do update set enabled=true,test_mode=true;
  items:=jsonb_build_array(
    jsonb_build_object('product_id',chosen,'variation_id',null,'price',3500,'quantity',1,'existing',2),
    jsonb_build_object('product_id',spare,'variation_id',null,'price',1200,'quantity',2,'existing',0)
  );
  begin
    perform public.prepare_whatsapp_cart(staff,buyer,'111',recipient_number,operation,jsonb_set(items,'{1,quantity}','6'));
    raise exception 'Excess quantity accepted';
  exception when raise_exception then
    if sqlerrm not like 'No single warehouse%' then raise; end if;
  end;
  if not exists(select from public.shopping_cart_items where cart_id=original and product_id=chosen and quantity=2)
    or exists(select from public.shopping_cart_items where cart_id=original and product_id=spare) then
    raise exception 'A failed request modified the cart';
  end if;
  link.id:=public.prepare_whatsapp_cart(staff,buyer,'111',recipient_number,operation,items);
  if public.prepare_whatsapp_cart(staff,buyer,'111',recipient_number,operation,items)<>link.id then
    raise exception 'Retry did not reuse link';
  end if;
  select * into strict link from public.whatsapp_cart_links where request_id=operation;
  if cardinality(link.item_ids)<>2 or link.cart_id<>original or
    (select count(*) from public.shopping_cart_items where cart_id=original)<>3 or
    exists(select from public.inventory_balances where warehouse_id=depot and reserved<>0) then
    raise exception 'Invalid selection or premature stock hold';
  end if;
  begin
    perform public.checkout_whatsapp_cart(link.id,staff,address,null,email_address,'01712345678',
      gen_random_uuid(),repeat('a',64),5900,link.item_ids);
    raise exception 'Wrong account accepted';
  exception when raise_exception then if sqlerrm<>'Order link unavailable' then raise; end if; end;
  begin
    update public.whatsapp_cart_links set expires_at=now()-interval '1 hour' where id=link.id;
    perform public.checkout_whatsapp_cart(link.id,buyer,address,null,email_address,'01712345678',
      gen_random_uuid(),repeat('b',64),5900,link.item_ids);
    raise exception 'Expired link accepted';
  exception when raise_exception then if sqlerrm<>'Order link unavailable' then raise; end if; end;
  begin
    update public.shopping_cart_items set quantity=4 where id=link.item_ids[1];
    perform public.checkout_whatsapp_cart(link.id,buyer,address,null,email_address,'01712345678',
      gen_random_uuid(),repeat('c',64),5900,link.item_ids);
    raise exception 'Modified quantity accepted';
  exception when raise_exception then if sqlerrm not like 'Your cart price or quantity changed%' then raise; end if; end;
  sale:=public.checkout_whatsapp_cart(link.id,buyer,address,null,email_address,'01712345678',
    gen_random_uuid(),repeat('d',64),5900,link.item_ids);
  if not exists(select from public.sales_orders where id=sale and total_amount=5900)
    or (select count(*) from public.shopping_cart_items where cart_id=original)<>1
    or not exists(select from public.shopping_cart_items where cart_id=original and product_id=old_product and quantity=3)
    then raise exception 'Incorrect order or unrelated item changed'; end if;
  begin
    perform public.checkout_whatsapp_cart(link.id,buyer,address,null,email_address,'01712345678',
      gen_random_uuid(),repeat('e',64),5900,link.item_ids);
    raise exception 'Repeated payment accepted';
  exception when raise_exception then if sqlerrm<>'Order link unavailable' then raise; end if; end;
end $test$;
rollback;
