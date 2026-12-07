begin;

do $$
declare
  administrator_id uuid := gen_random_uuid();
  target_id uuid := gen_random_uuid();
  customer_id uuid := gen_random_uuid();
  account_id uuid;
  template_id uuid;
  session_id uuid;
  portal text;
begin
  foreach account_id in array array[administrator_id, target_id, customer_id] loop
    insert into auth.users(id,email) values(account_id,account_id || '@test.invalid');
    insert into public.profiles(id,email,role,status)
      values(account_id,account_id || '@test.invalid',
        case when account_id=customer_id then 'customer'::public.account_role else 'admin'::public.account_role end,
        'active')
      on conflict (id) do update set role=excluded.role, status=excluded.status;
  end loop;
  insert into public.permission_templates(key,name)
    values('portal_test_' || replace(gen_random_uuid()::text,'-',''),'Employee portal test') returning id into template_id;
  insert into public.permission_template_items(template_id,permission_id)
    select template_id,id from public.permissions where key in ('dashboard.view','products.view');

  perform public.admin_set_profile_permissions(administrator_id,target_id,template_id,array['inventory.view'],array['products.view']);
  perform public.admin_update_profile_access(administrator_id,target_id,'admin','active');
  if (select array_agg(permission_key order by permission_key) from public.employee_portal_permissions_for_profile(target_id))
     is distinct from array['dashboard.view','inventory.view'] then
    raise exception 'The Administrator account did not keep its separate Employee permission template and overrides';
  end if;

  begin
    perform public.admin_set_profile_permissions(administrator_id,customer_id,template_id);
    raise exception 'A customer-only account received an Employee template';
  exception when raise_exception then
    if sqlerrm <> 'Target must have Employee portal access' then raise; end if;
  end;
  begin
    perform public.admin_set_profile_permissions(customer_id,target_id,template_id);
    raise exception 'A customer-only account managed Employee permissions';
  exception when raise_exception then
    if sqlerrm <> 'Active administrator required' then raise; end if;
  end;

  foreach portal in array array['admin','employee','customer'] loop
    session_id := gen_random_uuid();
    insert into auth.sessions(id,user_id) values(session_id,target_id);
    perform public.bind_sen_portal_session(session_id,target_id,portal);
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
      jsonb_build_object('role','authenticated','sub',target_id,'session_id',session_id)::text,true);

    if public.current_sen_portal_role() is distinct from portal
       or public.is_current_user_admin() is distinct from (portal='admin') then
      raise exception 'Incorrect portal identity or administrative access: %', portal;
    end if;
    if portal='admin' and not exists (
      select 1 from public.effective_permissions_for_profile(target_id) where permission_key='products.view'
    ) then
      raise exception 'Employee denial affected the Administrator portal';
    end if;
    if portal='employee' and (
      select array_agg(permission_key order by permission_key) from public.effective_permissions_for_profile(target_id)
    ) is distinct from array['dashboard.view','inventory.view'] then
      raise exception 'Employee portal did not apply its own assignments';
    end if;
    if portal='customer' and exists (select 1 from public.effective_permissions_for_profile(target_id)) then
      raise exception 'Employee permissions leaked into the Customer portal';
    end if;
    if portal<>'admin' then
      update public.profiles set full_name='Incorrect caller' where id=customer_id;
      if found then raise exception '% portal edited another user profile', portal; end if;
    end if;
    if has_function_privilege('public.admin_set_profile_permissions(uuid,uuid,uuid,text[],text[])','execute')
       or has_function_privilege('public.admin_update_profile_access(uuid,uuid,text,text,uuid)','execute')
       or has_function_privilege('public.employee_portal_permissions_for_profile(uuid)','execute') then
      raise exception 'A signed-in client can bypass the server-side Administrator gate';
    end if;

    execute 'reset role';
    perform set_config('request.jwt.claims','{}',true);
  end loop;

  perform public.admin_set_profile_permissions(target_id,target_id,template_id);
  if (select array_agg(permission_key order by permission_key) from public.employee_portal_permissions_for_profile(target_id))
     is distinct from array['dashboard.view','products.view'] then
    raise exception 'Saving updated Employee permissions did not remove the old overrides';
  end if;
end;
$$;

rollback;
