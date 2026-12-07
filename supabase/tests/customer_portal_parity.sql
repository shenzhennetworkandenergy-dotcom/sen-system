begin;

do $$
declare
  account_id uuid;
  session_id uuid;
  staff_session_id uuid;
  customer_job_id uuid;
  account_role text;
  payload constant jsonb := '{"goods_summary":"Portal test","shipping_method":"air","packages":[{"description":"Fixture","quantity":1}]}';
begin
  foreach account_role in array array['admin', 'employee', 'customer'] loop
    account_id := gen_random_uuid();
    session_id := gen_random_uuid();
    insert into auth.users(id,email,raw_user_meta_data)
      values(account_id,account_id || '@test.invalid','{"full_name":"Portal test"}');
    insert into public.profiles(id,email,full_name,role,status)
      values(account_id,account_id || '@test.invalid','Portal test',account_role::public.account_role,'active')
      on conflict (id) do update set role=excluded.role, status=excluded.status;

    insert into auth.sessions(id,user_id) values(session_id,account_id);
    perform public.bind_sen_portal_session(session_id,account_id,'customer');
    insert into public.customer_notifications(profile_id,notification_type,title,message,entity_type,href)
      values (account_id,'system','Customer update','Local fixture',null,null),
             (account_id,'system','HR review','Local fixture','hr_attendance_correction',null),
             (account_id,'quotation_assigned','Staff quotation','Local fixture','quotation_request','/admin/quotations/example');

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
      jsonb_build_object('role','authenticated','sub',account_id,'session_id',session_id)::text,true);
    if public.current_sen_portal_role() is distinct from 'customer'
      or public.is_current_user_admin()
      or exists (select 1 from public.effective_permissions_for_profile(account_id)) then
      raise exception 'Customer session retained staff privileges for %', account_role;
    end if;
    if not exists (select 1 from public.customer_notifications where title='Customer update')
      or exists (select 1 from public.customer_notifications where title in ('HR review','Staff quotation')) then
      raise exception 'Customer notification visibility differs for %', account_role;
    end if;
    customer_job_id := public.create_cargo_customer_request(account_id,payload);
    if not exists (select 1 from public.cargo_shipping_jobs where id=customer_job_id and customer_id=account_id) then
      raise exception 'Customer Cargo request missing for %', account_role;
    end if;
    execute 'reset role';

    if account_role in ('admin','employee') then
      staff_session_id := gen_random_uuid();
      insert into auth.sessions(id,user_id) values(staff_session_id,account_id);
      perform public.bind_sen_portal_session(staff_session_id,account_id,account_role);
      execute 'set local role authenticated';
      perform set_config('request.jwt.claims',
        jsonb_build_object('role','authenticated','sub',account_id,'session_id',staff_session_id)::text,true);
      if public.current_sen_portal_role() is distinct from account_role then
        raise exception 'Staff session did not keep its selected portal for %', account_role;
      end if;
      if not exists (select 1 from public.customer_notifications where title='Staff quotation') then
        raise exception 'Staff quotation notice unavailable for %', account_role;
      end if;
      if account_role='employee' and (not exists (select 1 from public.customer_notifications where title='HR review')
        or exists (select 1 from public.customer_notifications where title='Customer update')) then
        raise exception 'Employee notification visibility differs';
      end if;
      begin
        perform public.create_cargo_customer_request(account_id,payload);
        raise exception 'Customer Cargo opened from the % portal', account_role;
      exception when raise_exception then
        if sqlerrm <> 'Customer authentication required' then raise; end if;
      end;
      execute 'reset role';
    end if;
  end loop;
end;
$$;

rollback;
