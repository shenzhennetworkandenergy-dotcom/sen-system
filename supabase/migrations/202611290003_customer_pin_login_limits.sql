begin;

create table public.customer_pin_login_limits (
  scope text not null check (scope in ('network', 'account_short', 'account_daily')),
  subject text not null check (subject ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  attempts integer not null check (attempts > 0),
  primary key (scope, subject)
);

alter table public.customer_pin_login_limits enable row level security;
revoke all on table public.customer_pin_login_limits from public, anon, authenticated;
create index customer_pin_login_limits_expiry on public.customer_pin_login_limits (expires_at);

create function public.customer_pin_login_identity(requested_email text, requested_phone text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case when nullif(u.email, '') is not null then 'email:' || lower(u.email)
              else 'phone:+' || ltrim(u.phone, '+') end
  from auth.users u
  join public.profiles p on p.id = u.id
  where auth.role() = 'service_role'
    and p.role = 'customer' and p.status = 'active' and p.archived_at is null
    and (
      (requested_email is not null and u.email = lower(trim(requested_email)))
      or (requested_email is null and u.phone in (requested_phone, ltrim(requested_phone, '+')))
    )
  limit 1;
$$;

revoke all on function public.customer_pin_login_identity(text, text) from public, anon, authenticated;
grant execute on function public.customer_pin_login_identity(text, text) to service_role;

create function public.claim_customer_pin_login(requested_account text, requested_network text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  bucket record;
  checked_at timestamptz := statement_timestamp();
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Permission denied';
  end if;
  if coalesce(requested_account, '') !~ '^[0-9a-f]{64}$'
    or coalesce(requested_network, '') !~ '^[0-9a-f]{64}$' then
    return false;
  end if;

  -- Count each attempt before calling Auth, including simultaneous requests.
  for bucket in
    select * from (values
      (1, 'network', requested_network, interval '10 minutes', 60),
      (2, 'account_short', requested_account, interval '15 minutes', 5),
      (3, 'account_daily', requested_account, interval '24 hours', 15)
    ) as limits(position, scope, subject, duration, maximum)
    order by position
  loop
    insert into public.customer_pin_login_limits as usage (scope, subject, expires_at, attempts)
    values (bucket.scope, bucket.subject, checked_at + bucket.duration, 1)
    on conflict (scope, subject) do update
      set expires_at = case when usage.expires_at <= checked_at then excluded.expires_at else usage.expires_at end,
          attempts = case when usage.expires_at <= checked_at then 1 else usage.attempts + 1 end
      where usage.expires_at <= checked_at or usage.attempts < bucket.maximum;
    if not found then return false; end if;
  end loop;

  -- Bound retention without waiting on concurrent sign-ins.
  delete from public.customer_pin_login_limits
  where (scope, subject) in (
    select scope, subject from public.customer_pin_login_limits
    where expires_at < checked_at - interval '1 day'
    order by expires_at
    limit 10 for update skip locked
  );
  return true;
end;
$$;

revoke all on function public.claim_customer_pin_login(text, text) from public, anon, authenticated;
grant execute on function public.claim_customer_pin_login(text, text) to service_role;

create function public.clear_customer_pin_login_limit(requested_account text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Permission denied';
  end if;
  delete from public.customer_pin_login_limits
  where scope in ('account_short', 'account_daily') and subject = requested_account;
end;
$$;

revoke all on function public.clear_customer_pin_login_limit(text) from public, anon, authenticated;
grant execute on function public.clear_customer_pin_login_limit(text) to service_role;
notify pgrst, 'reload schema';

commit;
