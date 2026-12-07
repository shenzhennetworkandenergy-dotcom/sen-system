begin;

-- Shared by the Employee session and the Administrator's assignment editor.
-- The editor can review saved permissions on suspended accounts.
create or replace function public.employee_portal_permissions_for_profile(requested_profile_id uuid)
returns table(permission_key text) language sql stable security definer set search_path='' as $$
  select p.key
  from public.permissions p
  left join public.profile_permission_overrides o on o.profile_id=requested_profile_id and o.permission_id=p.id and o.is_active
  where p.is_active and exists (
    select 1 from public.profiles target where target.id=requested_profile_id
      and target.archived_at is null and target.role in ('employee','admin')
  ) and o.effect is distinct from 'deny'::public.permission_effect
    and (o.effect='allow'::public.permission_effect or (o.effect is null and exists(
      select 1 from public.profile_permission_templates a
      join public.permission_templates pt on pt.id=a.template_id and pt.is_active
      join public.permission_template_items i on i.template_id=pt.id and i.permission_id=p.id
      where a.profile_id=requested_profile_id and a.is_active
    )));
$$;

revoke all on function public.employee_portal_permissions_for_profile(uuid) from public,anon,authenticated;
grant execute on function public.employee_portal_permissions_for_profile(uuid) to service_role;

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
  select e.permission_key
  from target t
  cross join lateral public.employee_portal_permissions_for_profile(requested_profile_id) e
  where t.status='active' and t.role='employee';
$$;

create or replace function public.admin_update_profile_access(
  actor_profile_id uuid,
  target_profile_id uuid,
  requested_role text,
  requested_status text,
  requested_template_id uuid default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  actor_record public.profiles%rowtype;
  target_record public.profiles%rowtype;
  selected_template_id uuid;
  active_admin_count integer;
begin
  select * into actor_record from public.profiles where id=actor_profile_id for update;
  select * into target_record from public.profiles where id=target_profile_id for update;
  if actor_record.id is null or actor_record.role <> 'admin' or actor_record.status <> 'active' or actor_record.archived_at is not null then raise exception 'Active administrator required'; end if;
  if target_record.id is null or target_record.archived_at is not null then raise exception 'Target profile not found'; end if;
  if requested_role not in ('customer','employee','admin') or requested_status not in ('active','suspended','disabled') then raise exception 'Invalid role or status'; end if;
  if actor_profile_id=target_profile_id and (requested_role<>target_record.role::text or requested_status<>target_record.status::text) then raise exception 'Administrators cannot change their own role or status'; end if;
  if target_record.role='admin' and target_record.status='active' and (requested_role<>'admin' or requested_status<>'active') then
    select count(*) into active_admin_count from public.profiles where role='admin' and status='active' and archived_at is null;
    if active_admin_count<=1 then raise exception 'Cannot remove or suspend the final active admin'; end if;
  end if;
  if requested_role='employee' then
    select id into selected_template_id from public.permission_templates
      where id=coalesce(requested_template_id,(
        select a.template_id from public.profile_permission_templates a
        join public.permission_templates pt on pt.id=a.template_id and pt.is_active
        where a.profile_id=target_profile_id and a.is_active
      ),(select id from public.permission_templates where is_default and is_active limit 1)) and is_active;
    if selected_template_id is null then raise exception 'An active employee permission template is required'; end if;
    update public.profile_permission_templates set is_active=false where profile_id=target_profile_id and is_active;
    insert into public.profile_permission_templates(profile_id,template_id,assigned_by,is_active)
      values(target_profile_id,selected_template_id,actor_profile_id,true);
  elsif requested_role='customer' then
    update public.profile_permission_templates set is_active=false where profile_id=target_profile_id and is_active;
    update public.profile_permission_overrides set is_active=false,updated_at=now() where profile_id=target_profile_id and is_active;
  end if;
  update public.profiles set role=requested_role::public.account_role,status=requested_status::public.account_status,updated_at=now() where id=target_profile_id;
  insert into public.audit_logs(actor_id,actor_role,target_profile_id,action,module,entity_type,entity_id,description,old_values,new_values)
  values(actor_profile_id,actor_record.role,target_profile_id,'account.access_changed','users','profile',target_profile_id::text,'Account role or status changed.',
    jsonb_build_object('role',target_record.role,'status',target_record.status),jsonb_build_object('role',requested_role,'status',requested_status,'template_id',selected_template_id));
end;
$$;

create or replace function public.admin_set_profile_permissions(
  actor_profile_id uuid,
  target_profile_id uuid,
  requested_template_id uuid,
  allowed_permission_keys text[] default '{}',
  denied_permission_keys text[] default '{}'
) returns void language plpgsql security definer set search_path = '' as $$
declare actor_record public.profiles%rowtype; target_record public.profiles%rowtype; valid_count integer; requested_count integer;
begin
  select * into actor_record from public.profiles where id=actor_profile_id;
  select * into target_record from public.profiles where id=target_profile_id for update;
  if actor_record.id is null or actor_record.role<>'admin' or actor_record.status<>'active' or actor_record.archived_at is not null then raise exception 'Active administrator required'; end if;
  if target_record.id is null or target_record.archived_at is not null or target_record.role not in ('employee','admin') then
    raise exception 'Target must have Employee portal access';
  end if;
  if not exists(select 1 from public.permission_templates where id=requested_template_id and is_active) then raise exception 'Active template required'; end if;
  if allowed_permission_keys && denied_permission_keys then raise exception 'A permission cannot be both allowed and denied'; end if;
  requested_count:=coalesce(array_length(allowed_permission_keys,1),0)+coalesce(array_length(denied_permission_keys,1),0);
  select count(*) into valid_count from public.permissions where is_active and key=any(allowed_permission_keys||denied_permission_keys);
  if valid_count<>requested_count then raise exception 'One or more permission keys are invalid or duplicated'; end if;
  update public.profile_permission_templates set is_active=false where profile_id=target_profile_id and is_active;
  insert into public.profile_permission_templates(profile_id,template_id,assigned_by,is_active) values(target_profile_id,requested_template_id,actor_profile_id,true);
  update public.profile_permission_overrides set is_active=false,updated_at=now() where profile_id=target_profile_id and is_active;
  insert into public.profile_permission_overrides(profile_id,permission_id,effect,assigned_by,is_active)
    select target_profile_id,id,'allow'::public.permission_effect,actor_profile_id,true from public.permissions where key=any(allowed_permission_keys)
    on conflict(profile_id,permission_id) do update set effect='allow',assigned_by=excluded.assigned_by,is_active=true,updated_at=now();
  insert into public.profile_permission_overrides(profile_id,permission_id,effect,assigned_by,is_active)
    select target_profile_id,id,'deny'::public.permission_effect,actor_profile_id,true from public.permissions where key=any(denied_permission_keys)
    on conflict(profile_id,permission_id) do update set effect='deny',assigned_by=excluded.assigned_by,is_active=true,updated_at=now();
  insert into public.audit_logs(actor_id,actor_role,target_profile_id,action,module,entity_type,entity_id,description,new_values)
    values(actor_profile_id,actor_record.role,target_profile_id,'permissions.overrides_updated','permissions','profile',target_profile_id::text,'Employee portal template and overrides updated.',
      jsonb_build_object('template_id',requested_template_id,'allowed',allowed_permission_keys,'denied',denied_permission_keys));
end;
$$;

revoke all on function public.admin_update_profile_access(uuid,uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.admin_update_profile_access(uuid,uuid,text,text,uuid) to service_role;
revoke all on function public.admin_set_profile_permissions(uuid,uuid,uuid,text[],text[]) from public,anon,authenticated;
grant execute on function public.admin_set_profile_permissions(uuid,uuid,uuid,text[],text[]) to service_role;

notify pgrst, 'reload schema';
commit;
