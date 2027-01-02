-- Independent per-category overrides. The SEN catalogue and the CNY site remain unchanged.
create table public.waqia_usd_slides (
  category_id uuid primary key references public.business_categories(id) on delete cascade,
  revision integer not null check (revision > 0),
  state jsonb not null check (jsonb_typeof(state)='object' and (state->>'revision')::integer=revision),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.waqia_usd_slides enable row level security;
revoke all on public.waqia_usd_slides from public,anon,authenticated,service_role;
grant select on public.waqia_usd_slides to service_role;

-- The authenticated route validates fields and decodes images before invoking this function.
create function public.commit_waqia_usd_slide(actor_id uuid, target_id uuid, prior integer, document jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.waqia_website_editors e join public.profiles p on p.id=e.profile_id
    where e.profile_id=actor_id and p.role='admin' and p.status='active' and p.archived_at is null
    for share of e,p;
  if not found then raise exception 'Website permission required'; end if;
  perform 1 from public.business_categories c
    where c.id=target_id and c.is_active and c.archived_at is null for share;
  if not found then return false; end if;
  if prior is null or prior<0 or (document->>'revision')::integer is distinct from prior+1
     or not (document ?& array['draft','published','previous','canRestore'])
     or octet_length(document::text)>1250000 then
    raise exception 'Invalid slide revision';
  end if;
  if prior=0 then
    insert into public.waqia_usd_slides(category_id,revision,state,updated_by)
      values(target_id,1,document,actor_id) on conflict do nothing;
  else
    update public.waqia_usd_slides set revision=prior+1, state=document,updated_by=actor_id,updated_at=now()
      where category_id=target_id and revision=prior;
  end if;
  return found;
end $$;
revoke all on function public.commit_waqia_usd_slide(uuid,uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.commit_waqia_usd_slide(uuid,uuid,integer,jsonb) to service_role;
