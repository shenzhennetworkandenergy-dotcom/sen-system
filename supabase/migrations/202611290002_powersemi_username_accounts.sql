create table public.powersemi_customer_logins (
  profile_id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z][a-z0-9_-]{2,31}$'),
  auth_email text not null unique check (auth_email like '%@accounts.powersemi.invalid')
);

alter table public.powersemi_customer_logins enable row level security;
revoke all on public.powersemi_customer_logins from public, anon, authenticated;
grant select on public.powersemi_customer_logins to service_role;

create function public.sync_powersemi_customer_login()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  identity record;
  username text;
  owner_name text;
begin
  -- Auth writes app metadata after inserting the user in the same transaction.
  select email, phone, raw_app_meta_data into identity from auth.users where id = new.id;
  if not found then return null; end if;
  username := identity.raw_app_meta_data->>'powersemi_username';
  owner_name := identity.raw_app_meta_data->>'powersemi_owner_name';

  if tg_op = 'UPDATE' and old.raw_app_meta_data->>'powersemi_username' is not null then
    if identity.email is distinct from old.email
      or nullif(identity.phone, '') is not null
      or username is null then
      raise exception 'A PowerSemi login must keep its internal identity.' using errcode = '23514';
    end if;
    if username is not distinct from old.raw_app_meta_data->>'powersemi_username'
      and owner_name is not distinct from old.raw_app_meta_data->>'powersemi_owner_name' then
      return null;
    end if;
  end if;

  if username is null then
    if lower(identity.email) like '%@accounts.powersemi.invalid' then
      raise exception 'Reserved authentication domain.' using errcode = '23514';
    end if;
    return null;
  end if;

  if identity.email is null or identity.email not like '%@accounts.powersemi.invalid'
    or nullif(identity.phone, '') is not null
    or coalesce(length(trim(owner_name)), 0) not between 1 and 200 then
    raise exception 'Invalid PowerSemi customer identity.' using errcode = '23514';
  end if;

  insert into public.powersemi_customer_logins (profile_id, username, auth_email)
  values (new.id, username, identity.email)
  on conflict (profile_id) do update set username = excluded.username;

  -- The existing on_auth_user_created trigger runs first on insert.
  update public.profiles set
    full_name = owner_name, email = null, phone = null, updated_at = now()
  where id = new.id;
  return null;
end;
$$;

revoke all on function public.sync_powersemi_customer_login() from public, anon, authenticated;

create constraint trigger sync_powersemi_customer_login
after insert or update of email, phone, raw_app_meta_data on auth.users
deferrable initially deferred
for each row execute function public.sync_powersemi_customer_login();

create function public.current_powersemi_session_active()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.sessions
    where user_id = auth.uid() and id::text = auth.jwt()->>'session_id'
  );
$$;

revoke all on function public.current_powersemi_session_active() from public, anon;
grant execute on function public.current_powersemi_session_active() to authenticated;
