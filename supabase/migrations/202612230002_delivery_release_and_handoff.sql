begin;

-- One profile-scoped query for the schedule, without prices, phone numbers
-- or tracking secrets. The client receives only a district from the address.
create view public.delivery_schedule with (security_invoker = true) as
select d.effective_profile_id, d.assignment_id, d.queued_at, d.order_number,
  d.request_status, d.invoice_revision_pending, d.challan_id,
  jsonb_build_object('district', shipping_address_snapshot->>'district',
    'district_code', shipping_address_snapshot->>'district_code',
    'city', shipping_address_snapshot->>'city', 'region', shipping_address_snapshot->>'region',
    'address_line_1', shipping_address_snapshot->>'address_line_1',
    'address_line_2', shipping_address_snapshot->>'address_line_2',
    'country_code', shipping_address_snapshot->>'country_code') as destination,
  coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.product_name_snapshot,
    'quantity', i.quantity) order by i.created_at, i.id)
    from public.sales_order_items i where i.order_id = d.order_id and i.quantity > 0), '[]'::jsonb) as items
from public.delivery_work d join public.sales_orders s on d.order_id = s.id
where d.order_status <> 'cancelled' and d.request_status is distinct from 'cancelled';
revoke all on public.delivery_schedule from public, anon, authenticated;
grant select on public.delivery_schedule to service_role;

-- A warehouse release is not a grant of sales.create_delivery_challan.
-- Only this trigger (and the one-time repair below) may issue the missing
-- document from the final invoice and the actual confirmed release records.
create function public.ensure_released_sale_challan(request_key uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  sale_key uuid;
  invoice public.sale_documents%rowtype;
  released_by_id uuid;
  serials jsonb;
  revision integer;
  issued_at timestamptz := clock_timestamp();
begin
  select sale.id into sale_key
  from public.sales_stock_out_requests r
  join public.sale_delivery_jobs job on job.order_id = r.sales_order_id
  join public.sales_orders sale on sale.id = job.order_id and sale.fulfillment_warehouse_id = r.warehouse_id
  where r.id = request_key and r.status = 'fully_released' and r.remaining_quantity = 0
    and not r.invoice_revision_pending and sale.status not in ('draft','cancelled')
  for update of sale;
  if not found or exists (select from public.sale_documents
    where order_id = sale_key and document_type = 'delivery_challan' and status = 'generated')
  then return; end if;

  select d.* into strict invoice from public.sales_stock_out_requests r
  join public.sale_documents d on d.id = r.current_invoice_document_id and d.order_id = sale_key
  where r.id = request_key and d.document_type = 'invoice' and d.status = 'generated';

  select r.released_by into strict released_by_id from public.sales_stock_out_releases r
  where r.request_id = request_key and r.sales_order_id = sale_key and r.status = 'confirmed'
  order by r.released_at desc, r.id desc limit 1;
  select coalesce(jsonb_agg(jsonb_build_object(
    'sen_serial', s.sen_serial_snapshot, 'manufacturer_serial', s.manufacturer_serial_snapshot,
    'product_id', i.product_id) order by s.created_at, s.id), '[]'::jsonb)
  into serials
  from public.sales_stock_out_releases r
  join public.sales_stock_out_release_items i on i.release_id = r.id
  join public.sales_stock_out_release_serials s on s.release_item_id = i.id
  where r.request_id = request_key and r.status = 'confirmed';

  select coalesce(max(revision_number),0)+1 into revision from public.sale_documents
  where order_id = sale_key and document_type = 'delivery_challan';
  insert into public.sale_documents(order_id, document_number, document_type, status,
    snapshot, generated_by, revision_number)
  values (sale_key, 'SEN-DC-'||to_char(issued_at,'YYYYMMDD')||'-'||public.secure_random_digits(6),
    'delivery_challan', 'generated',
    invoice.snapshot || jsonb_build_object('serials',serials,'generated_at',issued_at,
      'revision_number',revision,'source_invoice_id',invoice.id,'stock_out_request_id',request_key),
    released_by_id, revision);
end $$;

create function public.issue_challan_on_stock_release()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.ensure_released_sale_challan(new.id);
  return new;
end $$;

-- A reserved tracking number alone is not a handoff. Both manual publication
-- and confirmation of a booked parcel persist the actual handoff timestamp.
create function public.complete_handed_off_delivery(sale_key uuid, handed_at timestamptz)
returns void language sql security definer set search_path = '' as $$
  update public.work_scheduler_assignments a
  set status = 'COMPLETED', reported_at = handed_at, updated_at = clock_timestamp(),
      report_note = coalesce(a.report_note, 'Parcel handed to Steadfast.')
  from public.delivery_work job
  where job.order_id = sale_key and job.assignment_id = a.id and a.status = 'PENDING'
    and handed_at is not null and job.order_status <> 'cancelled'
    and job.request_status = 'fully_released' and not job.invoice_revision_pending;
$$;

create function public.close_work_on_courier_handoff()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.complete_handed_off_delivery(new.order_id, new.handed_off_at);
  return new;
end $$;

revoke all on function public.ensure_released_sale_challan(uuid),
  public.issue_challan_on_stock_release(), public.complete_handed_off_delivery(uuid,timestamptz),
  public.close_work_on_courier_handoff() from public, anon, authenticated, service_role;

create trigger sale_delivery_challan_on_release after insert or update of status, invoice_revision_pending, current_invoice_document_id
  on public.sales_stock_out_requests for each row
  when (new.status = 'fully_released' and not new.invoice_revision_pending)
  execute function public.issue_challan_on_stock_release();

create trigger delivery_work_on_handoff after insert or update of handed_off_at
  on public.order_courier_deliveries for each row when (new.handed_off_at is not null)
  execute function public.close_work_on_courier_handoff();

-- Repair only open delivery work. Preserve all original EPS documents,
-- completed reports and cancelled work. No stock or booking is replayed.
do $$
declare job record;
begin
  for job in
    select d.*, c.handed_off_at from public.delivery_work d
    left join public.order_courier_deliveries c using(order_id)
    where d.task_status='PENDING' and d.request_status='fully_released'
      and not d.invoice_revision_pending and d.order_status <> 'cancelled'
      and (c.handed_off_at is not null or (d.source='sales' and d.challan_id is null))
  loop
    if job.source='sales' and job.challan_id is null and job.invoice_number is not null then
      perform public.ensure_released_sale_challan(job.request_id);
    end if;
    if job.handed_off_at is not null then
      perform public.complete_handed_off_delivery(job.order_id, job.handed_off_at);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
