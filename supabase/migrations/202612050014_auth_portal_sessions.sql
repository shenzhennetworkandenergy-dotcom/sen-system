begin;

create table public.sen_portal_sessions (
  session_id uuid primary key references auth.sessions(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  portal text not null check (portal in ('admin','employee','customer'))
);

alter table public.sen_portal_sessions enable row level security;
revoke all on public.sen_portal_sessions from public, anon, authenticated, service_role;

create function public.bind_sen_portal_session(requested_session uuid, requested_profile uuid, requested_portal text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not exists (
    select 1 from auth.sessions s join public.profiles p on p.id=s.user_id
      where s.id=requested_session and p.id=requested_profile and p.status='active' and p.archived_at is null
        and (requested_portal=p.role::text or requested_portal='customer' or (p.role='admin' and requested_portal='employee'))
  ) then raise exception 'The selected portal is not available for this session'; end if;

  insert into public.sen_portal_sessions(session_id,profile_id,portal)
  values (requested_session,requested_profile,requested_portal);
end $$;

create function public.current_sen_portal_role()
returns text language sql stable security definer set search_path='' as $$
  select case
    when s.portal is null or s.portal=p.role::text then p.role::text
    when p.role='admin' and s.portal='employee' then 'employee'
    else 'customer'
  end
  from public.profiles p
  left join public.sen_portal_sessions s on s.profile_id=p.id and s.session_id=(auth.jwt()->>'session_id')::uuid
  where p.id=auth.uid() and p.status='active' and p.archived_at is null
$$;

revoke all on function public.bind_sen_portal_session(uuid,uuid,text), public.current_sen_portal_role() from public, anon, authenticated;
grant execute on function public.bind_sen_portal_session(uuid,uuid,text) to service_role;
grant execute on function public.current_sen_portal_role() to authenticated, service_role;

create or replace function public.is_current_user_admin()
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce(public.current_sen_portal_role()='admin',false)
$$;

create or replace function public.is_hr_admin()
returns boolean language sql stable security definer set search_path='' as $$
  select public.is_current_user_admin()
$$;

alter policy "audit admin read" on public.audit_logs using (public.is_current_user_admin());
alter policy employee_loan_method_admin_read on public.employee_loan_repayment_method_changes using (public.is_current_user_admin());
alter policy "hr admin or owner reads employees" on public.hr_employee_records using (
  public.is_hr_admin() or (profile_id=auth.uid() and public.current_sen_portal_role()='employee')
);
alter policy "admin or owner read template assignment" on public.profile_permission_templates using (
  public.is_current_user_admin() or (profile_id=auth.uid() and public.current_sen_portal_role()='employee')
);
alter policy "admin or owner read permission overrides" on public.profile_permission_overrides using (
  public.is_current_user_admin() or (profile_id=auth.uid() and public.current_sen_portal_role()='employee')
);

create or replace function public.effective_permissions_for_profile(requested_profile_id uuid)
returns table(permission_key text) language sql stable security definer set search_path='' as $$
  with target as (
    select case when auth.uid()=p.id then public.current_sen_portal_role() else p.role::text end as role,
      p.status from public.profiles p
    where p.id=requested_profile_id and p.archived_at is null
      and (auth.uid()=requested_profile_id or public.is_current_user_admin() or auth.role()='service_role')
  )
  select p.key from public.permissions p,target t where t.status='active' and t.role='admin' and p.is_active
  union
  select p.key
  from public.permissions p
  cross join target t
  left join public.profile_permission_overrides o on o.profile_id=requested_profile_id and o.permission_id=p.id and o.is_active
  where t.status='active' and t.role='employee' and p.is_active and o.effect is distinct from 'deny'::public.permission_effect
    and (o.effect='allow'::public.permission_effect or (o.effect is null and exists(
      select 1 from public.profile_permission_templates a
      join public.permission_templates pt on pt.id=a.template_id and pt.is_active
      join public.permission_template_items i on i.template_id=pt.id and i.permission_id=p.id
      where a.profile_id=requested_profile_id and a.is_active
    )));
$$;

notify pgrst, 'reload schema';
commit;
