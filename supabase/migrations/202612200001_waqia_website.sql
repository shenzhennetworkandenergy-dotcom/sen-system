begin;

-- Explicit website scope, deliberately empty on installation.
create table public.waqia_website_editors (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  -- Granted explicitly to central super admins managing the header and license.
  can_manage_identity boolean not null default false
);
create table public.waqia_website (
  singleton boolean primary key default true check(singleton),
  revision integer not null default 0,
  state jsonb check (jsonb_typeof(state) = 'object')
);
insert into public.waqia_website default values;
create table public.waqia_website_history (
  revision integer primary key,
  actor uuid not null,
  action text not null check(action in ('save','publish','restore','discard')),
  changed_at timestamptz not null default now()
);
alter table public.waqia_website_editors enable row level security;
alter table public.waqia_website enable row level security;
alter table public.waqia_website_history enable row level security;
revoke all on public.waqia_website_editors, public.waqia_website, public.waqia_website_history from public, anon, authenticated;
grant select on public.waqia_website to authenticated;

create function public.can_edit_waqia_website()
returns boolean language sql stable security definer set search_path='' as $$
  select public.is_current_user_admin() and exists (
    select from public.waqia_website_editors e join public.profiles p on p.id=e.profile_id
    where p.id=auth.uid() and p.role='admin' and p.status='active' and p.archived_at is null
  )
$$;
revoke all on function public.can_edit_waqia_website() from public,anon,authenticated;
grant execute on function public.can_edit_waqia_website() to authenticated;

create function public.can_manage_waqia_identity()
returns boolean language sql stable security definer set search_path='' as $$
  select public.can_edit_waqia_website() and exists (
    select 1 from public.waqia_website_editors where profile_id=auth.uid() and can_manage_identity
  )
$$;
revoke all on function public.can_manage_waqia_identity() from public,anon,authenticated;
grant execute on function public.can_manage_waqia_identity() to authenticated;

create policy "Explicit Waqia editors read website drafts" on public.waqia_website
  for select to authenticated using ((select public.can_edit_waqia_website()));

create function public.published_waqia_website()
returns jsonb language sql stable security definer set search_path='' as $$
  select state->'published' from public.waqia_website where singleton
$$;
revoke all on function public.published_waqia_website() from public,anon,authenticated;
-- Only the website handler may read the raw publication. It filters banner
-- assignments through the current active SEN business categories before serving.
grant execute on function public.published_waqia_website() to service_role;

-- The authenticated Next handler validates the full document and checks the active
-- portal. Only its server role can write. Confirm the editor grant again at commit.
create function public.commit_waqia_website(actor_id uuid, prior integer, operation text, document jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  header_allowed boolean;
  existing jsonb;
  fallback constant text := '/waqia/assets/waqia-header.webp';
  license_default constant text := '/waqia/assets/license-view.webp';
begin
  select e.can_manage_identity into header_allowed
    from public.waqia_website_editors e join public.profiles p on p.id=e.profile_id
    where p.id=actor_id and p.role='admin' and p.status='active' and p.archived_at is null
    for share of e,p;
  if not found then raise exception 'Website permission required'; end if;
  if (document->>'revision')::integer is distinct from prior+1 or
     jsonb_typeof(document->'draft') is distinct from 'object' or
     jsonb_typeof(document->'published') is distinct from 'object' then
    raise exception 'Invalid revision';
  end if;
  select state into existing from public.waqia_website where singleton and revision=prior for update;
  if not found then return false; end if;
  -- Check both images for every write, including restore, discard and publish.
  if not header_allowed and (
     coalesce(existing #>> '{draft,identity,headerImage}',fallback) <>
       coalesce(document #>> '{draft,identity,headerImage}',fallback) or
     coalesce(existing #>> '{published,identity,headerImage}',fallback) <>
       coalesce(document #>> '{published,identity,headerImage}',fallback) or
     coalesce(existing #>> '{draft,identity,licenseImage}',license_default) <>
       coalesce(document #>> '{draft,identity,licenseImage}',license_default) or
     coalesce(existing #>> '{published,identity,licenseImage}',license_default) <>
       coalesce(document #>> '{published,identity,licenseImage}',license_default)
  ) then raise exception 'Waqia identity image permission required'; end if;
  update public.waqia_website set state=document,revision=prior+1 where singleton and revision=prior;
  if not found then return false; end if;
  insert into public.waqia_website_history(revision,actor,action) values(prior+1,actor_id,operation);
  return true;
end
$$;
revoke all on function public.commit_waqia_website(uuid,integer,text,jsonb) from public,anon,authenticated;
grant execute on function public.commit_waqia_website(uuid,integer,text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
