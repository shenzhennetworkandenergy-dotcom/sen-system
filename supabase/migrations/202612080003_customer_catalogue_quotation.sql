begin;

create or replace function public.save_customer_catalogue_quotation(
  requested_profile_id uuid,
  requested_quotation_id uuid,
  requested_subject text,
  requested_lines jsonb
) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  customer public.profiles%rowtype;
  entry record;
  product public.products%rowtype;
  variation public.product_variations%rowtype;
  price numeric;
  quote_currency text;
  quoted_name text;
  quoted_sku text;
  existing_owner uuid;
begin
  if coalesce(auth.role(),'')<>'service_role' then raise exception 'Permission denied'; end if;
  select * into customer from public.profiles
  where id=requested_profile_id and status='active' and archived_at is null;
  if not found then raise exception 'Active customer account required'; end if;
  if requested_quotation_id is null or jsonb_typeof(requested_lines) is distinct from 'array'
    or jsonb_array_length(requested_lines) not between 1 and 100 then
    raise exception 'Choose between 1 and 100 products';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(requested_quotation_id::text,2));
  select profile_id into existing_owner from public.quotation_requests where id=requested_quotation_id;
  if found then
    if existing_owner<>customer.id then raise exception 'Quotation request was already used'; end if;
    return requested_quotation_id;
  end if;
  if exists (
    select 1 from jsonb_to_recordset(requested_lines) as item(product_id uuid,variation_id uuid)
    group by product_id,variation_id having count(*)>1
  ) then raise exception 'Add each product configuration once'; end if;

  insert into public.quotation_requests(id,reference,profile_id,status,subject,company_name,created_by,updated_by)
  values(
    requested_quotation_id,'CQ-' || upper(replace(requested_quotation_id::text,'-','')),
    customer.id,'draft',coalesce(nullif(left(trim(requested_subject),200),''),'Catalogue quotation'),
    customer.company_name,customer.id,customer.id
  );

  for entry in select * from jsonb_to_recordset(requested_lines)
    as item(product_id uuid,variation_id uuid,quantity integer,expected_price numeric,currency text)
  loop
    if entry.quantity is null or entry.quantity not between 1 and 1000000 then
      raise exception 'Enter a valid whole-number quantity';
    end if;
    select * into product from public.products
    where id=entry.product_id and status='active' and public_catalogue_visible and archived_at is null;
    if not found then raise exception 'A selected product is no longer available'; end if;

    quoted_name := product.name;
    quoted_sku := product.sku;
    if product.product_type='variable' then
      select * into variation from public.product_variations
      where id=entry.variation_id and product_id=product.id and status='active';
      if not found then raise exception 'Select an available product configuration'; end if;
      price := coalesce(variation.sale_price,variation.regular_price);
      quoted_name := product.name || ' · ' || variation.combination_key;
      quoted_sku := variation.sku;
    else
      if entry.variation_id is not null then raise exception 'Unexpected product configuration'; end if;
      price := coalesce(product.sale_price,product.regular_price);
    end if;
    if price is null or price<0 then raise exception 'A selected product needs a price request'; end if;
    price := round(price,2);
    if price is distinct from entry.expected_price or product.currency::text is distinct from entry.currency then
      raise exception 'A catalogue price changed. Remove the item and add it again to review the latest price';
    end if;
    quote_currency := coalesce(quote_currency,product.currency);
    if quote_currency<>product.currency then raise exception 'Use a single currency per quotation'; end if;

    insert into public.quotation_request_items(
      quotation_id,product_id,variation_id,product_name_snapshot,sku_snapshot,
      quantity,currency,unit_price,target_price,line_subtotal,line_total
    ) values (
      requested_quotation_id,product.id,entry.variation_id,quoted_name,quoted_sku,
      entry.quantity,quote_currency,price,price,round(price*entry.quantity,2),round(price*entry.quantity,2)
    );
  end loop;

  update public.quotation_requests set currency=quote_currency where id=requested_quotation_id;
  perform public.refresh_quotation_totals(requested_quotation_id);
  return requested_quotation_id;
end;
$$;

revoke all on function public.save_customer_catalogue_quotation(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.save_customer_catalogue_quotation(uuid,uuid,text,jsonb) to service_role;

notify pgrst, 'reload schema';
commit;
