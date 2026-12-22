-- Only the admin portal can write these billing details. A profile may also have
-- a separate personal bill-to. Authentication, account ownership and roles stay put.
create table public.customer_billing_identities (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  main jsonb not null check (jsonb_typeof(main) = 'object'),
  personal jsonb,
  revision bigint not null default 0,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  check (personal is null or (
    nullif(btrim(main->>'company_name'),'') is not null and
    nullif(btrim(personal->>'full_name'),'') is not null and personal->>'company_name' is null
  ))
);
alter table public.customer_billing_identities enable row level security;
revoke all on public.customer_billing_identities from public, anon, authenticated;
grant select on public.customer_billing_identities to service_role;

create function public.initial_billing_identity(p public.profiles)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'company_name', nullif(btrim(p.company_name),''),
    'full_name', nullif(btrim(p.full_name),''),
    'email', case when p.email not ilike '%@accounts.powersemi.invalid' then p.email end,
    'phone', p.phone, 'alternate_phone', p.alternate_phone,
    'address_line', p.address_line, 'city', p.city, 'region', p.region,
    'postal_code', p.postal_code, 'country', p.country
  )
$$;
revoke all on function public.initial_billing_identity(public.profiles) from public, anon, authenticated;

create function public.derive_customer_type()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.company_name := nullif(btrim(new.company_name),'');
  if tg_op = 'UPDATE' and current_user in ('authenticated','anon')
      and new.company_name is distinct from nullif(btrim(old.company_name),'') then
    raise exception 'Only administrators can change the billing company';
  end if;
  new.customer_type := case when new.company_name is null then 'individual'::public.customer_type
                            else 'company'::public.customer_type end;
  return new;
end $$;
create trigger derive_customer_type before insert or update of company_name, customer_type
  on public.profiles for each row execute function public.derive_customer_type();

update public.profiles set customer_type = case when nullif(btrim(company_name),'') is null
    then 'individual'::public.customer_type else 'company'::public.customer_type end
  where customer_type is distinct from case when nullif(btrim(company_name),'') is null
    then 'individual'::public.customer_type else 'company'::public.customer_type end;

insert into public.customer_billing_identities(profile_id,main)
select p.id,public.initial_billing_identity(p) from public.profiles p;

create function public.initialize_customer_billing()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.customer_billing_identities(profile_id,main)
  values(new.id,public.initial_billing_identity(new));
  return new;
end $$;
create trigger initialize_customer_billing after insert on public.profiles
  for each row execute function public.initialize_customer_billing();

-- One transaction guards concurrent edits and keeps the directory in sync.
create function public.admin_save_billing_identity(
  actor_id uuid, target_id uuid, expected_role text, expected_revision bigint,
  expected_updated_at timestamptz, main_details jsonb, personal_details jsonb
) returns void language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles%rowtype;
  contact jsonb;
begin
  if auth.role() is distinct from 'service_role' or not exists (
    select 1 from public.profiles where id=actor_id and role='admin' and status='active' and archived_at is null
  ) then raise exception 'Administrator required'; end if;
  select * into p from public.profiles where id=target_id and role::text=expected_role
    and archived_at is null for update;
  if not found or p.updated_at is distinct from expected_updated_at then
    raise exception 'Profile changed. Refresh before saving.';
  end if;
  foreach contact in array array[main_details,personal_details] loop
    if contact is null then continue; end if;
    if jsonb_typeof(contact) <> 'object'
       or coalesce(nullif(btrim(contact->>'company_name'),''),nullif(btrim(contact->>'full_name'),'')) is null
       or contact - array['company_name','full_name','phone','alternate_phone','email','address_line','city','region','postal_code','country'] <> '{}'::jsonb
       or length(contact->>'email') > 320 or length(contact->>'phone') > 60
       or length(contact->>'full_name') > 200 or length(contact->>'company_name') > 200
       or length(contact->>'address_line') > 300 then raise exception 'Invalid billing information'; end if;
  end loop;
  update public.customer_billing_identities set main=main_details,personal=personal_details,
    revision=revision+1,updated_by=actor_id,updated_at=now()
    where profile_id=p.id and revision=expected_revision;
  if not found then raise exception 'Profile changed. Refresh before saving.'; end if;
  update public.profiles set
    company_name=main_details->>'company_name', full_name=main_details->>'full_name',
    phone=case when exists(select 1 from auth.users u where u.id=p.id and nullif(u.phone,'') is not null)
               then p.phone else main_details->>'phone' end,
    alternate_phone=main_details->>'alternate_phone', country=coalesce(main_details->>'country',p.country),
    address_line=main_details->>'address_line', city=main_details->>'city',
    region=main_details->>'region', postal_code=main_details->>'postal_code', updated_at=now()
    where id=p.id;
end $$;
revoke all on function public.admin_save_billing_identity(uuid,uuid,text,bigint,timestamptz,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.admin_save_billing_identity(uuid,uuid,text,bigint,timestamptz,jsonb,jsonb) to service_role;

-- Keep delivery (including a separate recipient) independent of the billing address.
alter table public.sales_orders add column billing_identity_snapshot jsonb;
create function public.order_billing_identity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  use_personal boolean := coalesce(current_setting('app.sen_personal_for',true) = new.customer_profile_id::text,false);
  details jsonb;
begin
  select case when use_personal then personal else main end into details
    from public.customer_billing_identities where profile_id=new.customer_profile_id;
  if use_personal and details is null then raise exception 'Personal billing is unavailable for this customer'; end if;
  new.billing_identity_snapshot := details || jsonb_build_object('personal',use_personal);
  return new;
end $$;
create trigger order_billing_identity before insert on public.sales_orders
  for each row execute function public.order_billing_identity();

-- Take a new copy when a document is issued, including a collection on an old invoice.
-- Never silently move a personal purchase to the company if personal billing is retired.
create function public.issued_customer_identity(s public.sales_orders, is_receipt boolean)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  old_identity jsonb := s.billing_identity_snapshot;
  details jsonb;
  addr jsonb := coalesce(s.billing_address_snapshot,s.shipping_address_snapshot,'{}');
  use_personal boolean := coalesce((old_identity->>'personal')::boolean,false);
begin
  select case when use_personal then coalesce(personal,old_identity) else main end into details
    from public.customer_billing_identities where profile_id=s.customer_profile_id;
  details := coalesce(details,old_identity,'{}');
  if nullif(details->>'address_line','') is not null and (is_receipt or s.billing_address_id is null
       or s.billing_address_id=s.shipping_address_id or use_personal) then
    addr := jsonb_build_object('address_line_1',details->>'address_line','city',details->>'city',
      'region',details->>'region','postal_code',details->>'postal_code','country_code',details->>'country');
  end if;
  return details || jsonb_build_object(
    'personal',use_personal,'address',addr,
    'phone',coalesce(details->>'phone',addr->>'phone',s.shipping_address_snapshot->>'phone'),
    'full_name',case when details->>'company_name' is null
        then coalesce(details->>'full_name',addr->>'recipient_name',s.shipping_address_snapshot->>'recipient_name')
        else details->>'full_name' end
  );
end $$;
revoke all on function public.issued_customer_identity(public.sales_orders,boolean) from public,anon,authenticated;

create function public.freeze_sale_document_identity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare identity_copy jsonb;
begin
  select public.issued_customer_identity(s,false) into strict identity_copy
    from public.sales_orders s where s.id=new.order_id;
  new.snapshot := new.snapshot || jsonb_build_object('billing_identity',identity_copy);
  return new;
end $$;
create trigger freeze_sale_document_identity before insert on public.sale_documents
  for each row execute function public.freeze_sale_document_identity();

-- Receipts previously read the live profile at print time. Preserve the values
-- visible at migration without editing any existing invoice, payment or order.
create table public.sale_receipt_billing (
  payment_id uuid primary key references public.sale_payments(id) on delete cascade,
  snapshot jsonb not null
);
alter table public.sale_receipt_billing enable row level security;
revoke all on public.sale_receipt_billing from public,anon,authenticated;
grant select on public.sale_receipt_billing to service_role;
create function public.freeze_sale_receipt_identity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.sale_receipt_billing(payment_id,snapshot)
    select new.id, public.issued_customer_identity(s,true) from public.sales_orders s where s.id=new.order_id
    on conflict(payment_id) do nothing;
  return new;
end $$;
create trigger freeze_sale_receipt_identity after insert or update of status on public.sale_payments
  for each row when (new.status='received') execute function public.freeze_sale_receipt_identity();
insert into public.sale_receipt_billing(payment_id,snapshot)
select pay.id, jsonb_build_object('legacy',true,'full_name',p.full_name,'company_name',p.company_name,
  'phone',p.phone,'email',p.email,'address',coalesce(s.billing_address_snapshot,s.shipping_address_snapshot,'{}'))
from public.sale_payments pay join public.sales_orders s on s.id=pay.order_id
left join public.profiles p on p.id=s.customer_profile_id where pay.status='received'
on conflict(payment_id) do nothing;

-- Personal bills reuse the existing transaction, including all stock and payment checks.
-- Restore the transaction setting on exit. The identity is always looked up by owner.

create function public.create_minimal_sale(
  actor_profile_id uuid,
  requested_customer_id uuid,
  requested_address_id uuid,
  requested_address jsonb,
  requested_billing_address_id uuid,
  requested_billing_address jsonb,
  requested_warehouse_id uuid,
  requested_source text,
  requested_expected_delivery_date date,
  requested_discount numeric,
  requested_shipping numeric,
  requested_service numeric,
  requested_tax numeric,
  requested_internal_notes text,
  requested_customer_notes text,
  requested_items jsonb,
  requested_adjustments jsonb, requested_personal_billing boolean
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  previous_value text := current_setting('app.sen_personal_for',true);
  result uuid;
begin
  if requested_personal_billing then
    perform set_config('app.sen_personal_for', requested_customer_id::text, true);
  end if;
  result := public.create_minimal_sale(
    actor_profile_id,
    requested_customer_id,
    requested_address_id,
    requested_address,
    requested_billing_address_id,
    requested_billing_address,
    requested_warehouse_id,
    requested_source,
    requested_expected_delivery_date,
    requested_discount,
    requested_shipping,
    requested_service,
    requested_tax,
    requested_internal_notes,
    requested_customer_notes,
    requested_items,
    requested_adjustments
  );
  perform set_config('app.sen_personal_for',coalesce(previous_value,''),true);
  return result;
end $$;
revoke all on function public.create_minimal_sale(uuid,uuid,uuid,jsonb,uuid,jsonb,uuid,text,date,numeric,numeric,numeric,numeric,text,text,jsonb,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.create_minimal_sale(uuid,uuid,uuid,jsonb,uuid,jsonb,uuid,text,date,numeric,numeric,numeric,numeric,text,text,jsonb,jsonb,boolean) to service_role;

create function public.create_sale_from_quotation(
  actor_profile_id uuid,
  requested_quotation_id uuid,
  requested_customer_id uuid,
  requested_address_id uuid,
  requested_address jsonb,
  requested_billing_address_id uuid,
  requested_billing_address jsonb,
  requested_warehouse_id uuid,
  requested_source text,
  requested_expected_delivery_date date,
  requested_discount numeric,
  requested_shipping numeric,
  requested_service numeric,
  requested_tax numeric,
  requested_internal_notes text,
  requested_customer_notes text,
  requested_items jsonb,
  requested_adjustments jsonb, requested_personal_billing boolean
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  previous_value text := current_setting('app.sen_personal_for',true);
  result jsonb;
begin
  if requested_personal_billing then
    perform set_config('app.sen_personal_for', requested_customer_id::text, true);
  end if;
  result := public.create_sale_from_quotation(
    actor_profile_id,
    requested_quotation_id,
    requested_customer_id,
    requested_address_id,
    requested_address,
    requested_billing_address_id,
    requested_billing_address,
    requested_warehouse_id,
    requested_source,
    requested_expected_delivery_date,
    requested_discount,
    requested_shipping,
    requested_service,
    requested_tax,
    requested_internal_notes,
    requested_customer_notes,
    requested_items,
    requested_adjustments
  );
  perform set_config('app.sen_personal_for',coalesce(previous_value,''),true);
  return result;
end $$;
revoke all on function public.create_sale_from_quotation(uuid,uuid,uuid,uuid,jsonb,uuid,jsonb,uuid,text,date,numeric,numeric,numeric,numeric,text,text,jsonb,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.create_sale_from_quotation(uuid,uuid,uuid,uuid,jsonb,uuid,jsonb,uuid,text,date,numeric,numeric,numeric,numeric,text,text,jsonb,jsonb,boolean) to service_role;

create function public.customer_checkout_product_eps(
  actor_profile_id uuid,
  requested_address_id uuid,
  requested_email text,
  requested_phone text,
  requested_operation_id uuid,
  requested_fingerprint text,
  requested_expected_total numeric,
  requested_product_id uuid,
  requested_variation_id uuid,
  requested_quantity integer,
  requested_new_address jsonb, requested_personal_billing boolean
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  previous_value text := current_setting('app.sen_personal_for',true);
  result uuid;
begin
  if requested_personal_billing then
    perform set_config('app.sen_personal_for', actor_profile_id::text, true);
  end if;
  result := public.customer_checkout_product_eps(
    actor_profile_id,
    requested_address_id,
    requested_email,
    requested_phone,
    requested_operation_id,
    requested_fingerprint,
    requested_expected_total,
    requested_product_id,
    requested_variation_id,
    requested_quantity,
    requested_new_address
  );
  perform set_config('app.sen_personal_for',coalesce(previous_value,''),true);
  return result;
end $$;
revoke all on function public.customer_checkout_product_eps(uuid,uuid,text,text,uuid,text,numeric,uuid,uuid,integer,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.customer_checkout_product_eps(uuid,uuid,text,text,uuid,text,numeric,uuid,uuid,integer,jsonb,boolean) to service_role;

create function public.customer_checkout_selected_cart_eps(
  actor_profile_id uuid,
  requested_address_id uuid,
  requested_notes text,
  requested_email text,
  requested_phone text,
  requested_operation_id uuid,
  requested_fingerprint text,
  requested_expected_total numeric,
  requested_item_ids uuid[], requested_personal_billing boolean
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  previous_value text := current_setting('app.sen_personal_for',true);
  result uuid;
begin
  if requested_personal_billing then
    perform set_config('app.sen_personal_for', actor_profile_id::text, true);
  end if;
  result := public.customer_checkout_selected_cart_eps(
    actor_profile_id,
    requested_address_id,
    requested_notes,
    requested_email,
    requested_phone,
    requested_operation_id,
    requested_fingerprint,
    requested_expected_total,
    requested_item_ids
  );
  perform set_config('app.sen_personal_for',coalesce(previous_value,''),true);
  return result;
end $$;
revoke all on function public.customer_checkout_selected_cart_eps(uuid,uuid,text,text,text,uuid,text,numeric,uuid[],boolean) from public,anon,authenticated;
grant execute on function public.customer_checkout_selected_cart_eps(uuid,uuid,text,text,text,uuid,text,numeric,uuid[],boolean) to service_role;
create function public.create_sales_order(
  actor_profile_id uuid, requested_customer_id uuid, requested_address_id uuid, requested_address jsonb,
  requested_warehouse_id uuid, requested_currency text, requested_discount numeric, requested_shipping numeric,
  requested_tax numeric, requested_internal_notes text, requested_customer_notes text, requested_items jsonb,
  requested_personal_billing boolean
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  previous_value text := current_setting('app.sen_personal_for',true);
  result uuid;
begin
  if requested_personal_billing then
    perform set_config('app.sen_personal_for', requested_customer_id::text, true);
  end if;
  result := public.create_sales_order(
    actor_profile_id, requested_customer_id, requested_address_id, requested_address, requested_warehouse_id,
    requested_currency, requested_discount, requested_shipping, requested_tax, requested_internal_notes,
    requested_customer_notes, requested_items
  );
  perform set_config('app.sen_personal_for',coalesce(previous_value,''),true);
  return result;
end $$;
revoke all on function public.create_sales_order(uuid,uuid,uuid,jsonb,uuid,text,numeric,numeric,numeric,text,text,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.create_sales_order(uuid,uuid,uuid,jsonb,uuid,text,numeric,numeric,numeric,text,text,jsonb,boolean) to service_role;
notify pgrst, 'reload schema';
