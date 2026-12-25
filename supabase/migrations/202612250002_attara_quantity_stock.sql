begin;

-- Use the same business category as the brand panel, scoped to the Al Attara brand.
create or replace function public.is_attara_fragrance(brand uuid, business uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.brands b where b.id=brand and lower(btrim(b.name))='al attara')
     and exists(select 1 from public.business_categories c
                where c.id=business and lower(btrim(c.name))='fragrances & perfumery');
$$;
revoke all on function public.is_attara_fragrance(uuid,uuid) from public, anon, authenticated;
grant execute on function public.is_attara_fragrance(uuid,uuid) to service_role;

-- Enforce the same policy for central saves, imports, restored products and brand uploads.
create or replace function public.attara_quantity_stock()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.status<>'archived' and new.serial_tracking_required
     and public.is_attara_fragrance(new.brand_id,new.business_category_id) then
    new.serial_tracking_required:=false;
  end if;
  return new;
end $$;
revoke all on function public.attara_quantity_stock() from public, anon, authenticated;
drop trigger if exists attara_quantity_stock on public.products;
create trigger attara_quantity_stock
  before insert or update of serial_tracking_required,brand_id,business_category_id,status
  on public.products for each row execute function public.attara_quantity_stock();

-- Includes the seven combos and twenty singles. Do not reconstruct balances from
-- serials or rewrite reservations, past invoices, order snapshots or serial history.
update public.products p
set serial_tracking_required=false,updated_at=clock_timestamp()
where p.status<>'archived' and p.serial_tracking_required
  and public.is_attara_fragrance(p.brand_id,p.business_category_id);

-- The purchasing workflow creates SEN codes even for non-serialized items.
-- Skip only these fragrances, keeping the original workflow for every other line.
create or replace function public.confirm_purchase_order_and_generate_serials(
  actor_profile_id uuid,
  requested_order_id uuid,
  requested_note text default null
) returns integer
language plpgsql security definer set search_path=''
as $$
declare
  order_row public.purchase_orders%rowtype;
  order_item public.purchase_order_items%rowtype;
  product_row public.products%rowtype;
  remaining integer;
  chunk_size integer;
  batch_id uuid;
  serial_id uuid;
  generated text;
  generated_count integer:=0;
  i integer;
begin
  perform public.assert_actor_permission(actor_profile_id,'purchasing.approve');
  select * into order_row from public.purchase_orders where id=requested_order_id for update;
  if order_row.id is null then raise exception 'Purchase order not found'; end if;
  if order_row.status='ordered' then
    return (select count(*)::integer from public.serial_numbers sn join public.purchase_order_items poi on poi.id=sn.purchase_order_item_id where poi.purchase_order_id=requested_order_id);
  end if;
  if order_row.status<>'approved' then raise exception 'Only approved purchase orders can be confirmed'; end if;

  perform public.transition_purchase_order(actor_profile_id,requested_order_id,'order',requested_note);

  for order_item in select * from public.purchase_order_items where purchase_order_id=requested_order_id order by created_at,id loop
    select * into product_row from public.products where id=order_item.product_id;
    if public.is_attara_fragrance(product_row.brand_id,product_row.business_category_id) then
      continue;
    end if;
    if order_item.quantity_ordered<>trunc(order_item.quantity_ordered) then
      raise exception 'Purchase quantities must be whole numbers before SEN codes can be generated';
    end if;
    remaining:=order_item.quantity_ordered::integer - (
      select count(*)::integer from public.serial_numbers where purchase_order_item_id=order_item.id
    );
    while remaining>0 loop
      chunk_size:=least(remaining,500);
      batch_id:=gen_random_uuid();
      insert into public.serial_generation_batches(
        id,product_id,variation_id,expected_warehouse_id,quantity,condition,notes,status,generated_by,generated_at
      ) values(
        batch_id,order_item.product_id,order_item.variation_id,order_row.destination_warehouse_id,
        chunk_size,'new','Expected against '||order_row.order_number,'generated',actor_profile_id,now()
      );
      for i in 1..chunk_size loop
        generated:=public.next_sen_serial(order_item.product_id);
        serial_id:=gen_random_uuid();
        insert into public.serial_numbers(
          id,sen_serial,barcode_value,product_id,variation_id,warehouse_id,status,condition,
          acquisition_reference,notes,generation_batch_id,generated_at,generated_by,purchase_order_item_id
        ) values(
          serial_id,generated,generated,order_item.product_id,order_item.variation_id,null,'expected','new',
          order_row.order_number,'Generated when supplier order was confirmed',batch_id,now(),actor_profile_id,order_item.id
        );
        insert into public.serial_number_history(
          serial_number_id,event_type,new_sen_serial,new_status,new_warehouse_id,reason,actor_id
        ) values(serial_id,'generated',generated,'expected',order_row.destination_warehouse_id,'Supplier order '||order_row.order_number,actor_profile_id);
      end loop;
      generated_count:=generated_count+chunk_size;
      remaining:=remaining-chunk_size;
    end loop;
  end loop;
  return generated_count;
end $$;
revoke all on function public.confirm_purchase_order_and_generate_serials(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.confirm_purchase_order_and_generate_serials(uuid,uuid,text) to service_role;

-- A receipt for a pre-existing purchase must not activate its old expected codes.
create or replace function public.activate_nonserialized_purchase_serials()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(
    select 1 from public.purchase_order_items i join public.products p on p.id=i.product_id
    where i.id=new.purchase_order_item_id and public.is_attara_fragrance(p.brand_id,p.business_category_id)
  ) then return new; end if;
  update public.serial_numbers
  set warehouse_id=(select warehouse_id from public.purchase_receipts where id=new.purchase_receipt_id),
      status='available',received_at=now(),received_by=(select received_by from public.purchase_receipts where id=new.purchase_receipt_id),
      notes='Received on '||(select receipt_number from public.purchase_receipts where id=new.purchase_receipt_id)
  where id in (
    select id from public.serial_numbers
    where purchase_order_item_id=new.purchase_order_item_id and status='expected'
    order by generated_at,id limit new.quantity_received::integer
  );
  return new;
end $$;
notify pgrst,'reload schema';
commit;
