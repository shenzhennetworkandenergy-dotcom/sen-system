-- Only the sign-in service can retrieve a sealed PIN for a verified mailbox.
-- Auth remains the verifier. A credential or email change invalidates the saved copy.
begin;

create table public.customer_pin_delivery (
  email text primary key,
  profile_id uuid references auth.users(id) on delete cascade,
  revision text not null,
  sealed_pin text not null check (length(sealed_pin) between 42 and 100),
  activated boolean not null,
  saved_at timestamptz not null default now(),
  last_sent_at timestamptz,
  window_start timestamptz,
  sends integer not null default 0,
  check (not activated or profile_id is not null)
);
alter table public.customer_pin_delivery enable row level security;
revoke all on public.customer_pin_delivery from public, anon, authenticated, service_role;
create index customer_pin_delivery_pending on public.customer_pin_delivery(saved_at) where not activated;

-- This is a private lookup. Never return its contents in a client action.
create or replace function public.customer_pin_mailbox(requested_email text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  target record;
  current_revision text := 'new';
  saved public.customer_pin_delivery%rowtype;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'Permission denied'; end if;
  select u.id, p.role, p.status, p.archived_at, p.phone, u.deleted_at, u.banned_until,
    u.email_confirmed_at is not null as verified,
    coalesce(u.encrypted_password,'') <> '' as has_password,
    -- Admin-created email-only accounts may already have a random Auth password.
    -- A prior issuance, PIN login or the email registration form identifies a legacy PIN.
    (exists(select from public.audit_logs a where a.target_profile_id=u.id and (
      a.action='account.password_reset_by_admin' or (a.action='auth.login' and a.metadata->>'method'='customer_pin')
    )) or (u.raw_user_meta_data ? 'customer_type' and u.raw_user_meta_data ? 'country'
      and not (u.raw_user_meta_data ? 'role'))) as known_pin,
    encode(sha256(convert_to(jsonb_build_array(u.id,u.email,u.encrypted_password)::text,'UTF8')), 'hex') as revision
  into target from auth.users u left join public.profiles p on p.id=u.id
  where lower(u.email)=requested_email and u.is_sso_user is not true limit 1;

  if found then
    if target.role is distinct from 'customer' or target.status is distinct from 'active'
      or target.archived_at is not null or target.deleted_at is not null or target.banned_until>now()
      then return jsonb_build_object('blocked',true); end if;
    current_revision := target.revision;
  end if;
  select * into saved from public.customer_pin_delivery
  where email=requested_email and revision=current_revision and profile_id is not distinct from target.id
    and ((activated and target.verified) or (not activated and saved_at>now()-interval '5 minutes'));
  return jsonb_build_object('id',target.id,'revision',current_revision,'phone',target.phone,
    'verified',coalesce(target.verified,false),'knownPin',coalesce(target.known_pin,false),'hasPassword',coalesce(target.has_password,false),
    'sealed',saved.sealed_pin,'active',coalesce(saved.activated,false));
end $$;

create function public.save_customer_pin_delivery(
  requested_email text, expected_revision text, sealed text, activate boolean
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  box jsonb;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'Permission denied'; end if;
  perform pg_advisory_xact_lock(hashtextextended(requested_email, 138));
  box := public.customer_pin_mailbox(requested_email);
  if box->>'revision' is distinct from expected_revision or box ? 'blocked'
    or (activate and not ((box->>'verified')::boolean and (box->>'hasPassword')::boolean))
    or (not activate and (box->>'active')::boolean) then return false; end if;

  insert into public.customer_pin_delivery(email,profile_id,revision,sealed_pin,activated)
    values(requested_email,(box->>'id')::uuid,expected_revision,sealed,activate)
  on conflict(email) do update set profile_id=excluded.profile_id, revision=excluded.revision,
    sealed_pin=excluded.sealed_pin, activated=excluded.activated, saved_at=now();
  delete from public.customer_pin_delivery where email in (
    select email from public.customer_pin_delivery where not activated and saved_at<now()-interval '1 day'
    order by saved_at limit 50 for update skip locked);
  return true;
end $$;

-- PIN reminders never issue or consume an OTP and never reset the login attempt budget.
create function public.claim_customer_pin_reminder(requested_email text, expected_revision text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'Permission denied'; end if;
  if public.customer_pin_mailbox(requested_email)->>'revision' is distinct from expected_revision then return false; end if;
  update public.customer_pin_delivery set last_sent_at=now(),
    sends=case when window_start is null or window_start<=now()-interval '1 hour' then 1 else sends+1 end,
    window_start=case when window_start is null or window_start<=now()-interval '1 hour' then now() else window_start end
  where email=requested_email and revision=expected_revision and activated
    and (last_sent_at is null or last_sent_at<=now()-interval '1 minute')
    and (sends<5 or window_start<=now()-interval '1 hour');
  return found;
end $$;

revoke all on function public.customer_pin_mailbox(text), public.save_customer_pin_delivery(text,text,text,boolean),
  public.claim_customer_pin_reminder(text,text) from public, anon, authenticated;
grant execute on function public.customer_pin_mailbox(text), public.save_customer_pin_delivery(text,text,text,boolean),
  public.claim_customer_pin_reminder(text,text) to service_role;

notify pgrst, 'reload schema';
commit;
