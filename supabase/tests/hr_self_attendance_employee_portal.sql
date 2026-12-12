begin;

do $$
declare
  rpc constant text := 'public.hr_record_self_attendance(uuid,text,text)';
  account_id uuid;
  base_role public.account_role;
  employee_id uuid;
  check_in_id uuid;
  check_out_id uuid;
begin
  if not has_function_privilege('service_role', rpc, 'execute')
     or has_function_privilege('authenticated', rpc, 'execute')
     or has_function_privilege('anon', rpc, 'execute') then
    raise exception 'Self-attendance must be callable only by the trusted app server';
  end if;

  foreach base_role in array array['admin', 'employee', 'customer']::public.account_role[] loop
    account_id := gen_random_uuid();
    insert into auth.users (id, email) values (account_id, account_id || '@test.invalid');
    insert into public.profiles (id, email, role, status)
      values (account_id, account_id || '@test.invalid', base_role, 'active')
      on conflict (id) do update set role = excluded.role, status = excluded.status;
    insert into public.hr_employee_records (profile_id, employee_number, job_title, hire_date)
      values (account_id, 'ATTENDANCE-TEST-' || account_id, 'Attendance Test', current_date)
      returning id into employee_id;

    if base_role = 'customer' then
      begin
        perform public.hr_record_self_attendance(account_id, 'check_in', 'Asia/Dhaka');
        raise exception 'A customer account was allowed to record attendance';
      exception when raise_exception then
        if sqlerrm <> 'An active employee HR record is required to record attendance' then raise; end if;
      end;
      continue;
    end if;

    select attendance_id into strict check_in_id
      from public.hr_record_self_attendance(account_id, 'check_in', 'Asia/Dhaka');
    select attendance_id into strict check_out_id
      from public.hr_record_self_attendance(account_id, 'check_out', 'Asia/Dhaka');
    if check_in_id is distinct from check_out_id or not exists (
      select 1 from public.hr_attendance
      where id = check_in_id and employee_record_id = employee_id and recorded_by = account_id
        and source = 'self_service' and check_out >= check_in
    ) then
      raise exception 'Both punches must update the same HR record for account role %', base_role;
    end if;
    if (select role from public.profiles where id = account_id) is distinct from base_role then
      raise exception 'Recording attendance changed the account role';
    end if;

    if base_role = 'admin' then
      update public.hr_employee_records set archived_at = now() where id = employee_id;
      begin
        perform public.hr_record_self_attendance(account_id, 'check_in', 'Asia/Dhaka');
        raise exception 'An archived HR record was allowed to record attendance';
      exception when raise_exception then
        if sqlerrm <> 'An active employee HR record is required to record attendance' then raise; end if;
      end;
    end if;
  end loop;
end $$;

rollback;
