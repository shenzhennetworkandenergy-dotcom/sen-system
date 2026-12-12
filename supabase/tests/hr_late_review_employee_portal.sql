begin;
set local request.jwt.claim.role = 'service_role';
set local request.jwt.claims = '{"role":"service_role"}';

do $$
declare
  rpc constant text := 'public.hr_request_late_review(uuid,date,text)';
  base_role public.account_role;
  account_id uuid;
  employee_id uuid;
  late_attendance_id uuid;
  attendance_day date := (now() at time zone 'Asia/Dhaka')::date - 1;
begin
  if not has_function_privilege('service_role', rpc, 'execute')
     or has_function_privilege('authenticated', rpc, 'execute')
     or has_function_privilege('anon', rpc, 'execute') then
    raise exception 'Late reviews must be submitted through the trusted app server';
  end if;

  foreach base_role in array array['admin', 'employee', 'customer']::public.account_role[] loop
    account_id := gen_random_uuid();
    insert into auth.users (id, email, raw_user_meta_data)
      values (account_id, account_id || '@sen.test', '{"full_name":"Late Review Regression"}');
    insert into public.profiles (id, email, full_name, role, status)
      values (account_id, account_id || '@sen.test', 'Late Review Regression', base_role, 'active')
      on conflict (id) do update set role = excluded.role, status = excluded.status;
    insert into public.hr_employee_records (profile_id, employee_number, job_title, hire_date)
      values (account_id, 'LATE-TEST-' || account_id, 'Late Review Regression', attendance_day - 1)
      returning id into employee_id;
    insert into public.hr_attendance (
      employee_record_id, work_date, status, source, timezone, check_in, check_out, scheduled_weekly_off
    )
      values (employee_id, attendance_day, 'late', 'self_service', 'Asia/Dhaka',
        (attendance_day + time '10:00') at time zone 'Asia/Dhaka',
        (attendance_day + time '18:00') at time zone 'Asia/Dhaka', false)
      returning id into late_attendance_id;

    if base_role = 'customer' then
      begin
        perform public.hr_request_late_review(account_id, attendance_day, 'Test late arrival');
        raise exception 'A customer account was allowed to request late review';
      exception when raise_exception then
        if sqlerrm <> 'Choose a recorded late day from your attendance' then raise; end if;
      end;
      continue;
    end if;

    perform public.hr_request_late_review(account_id, attendance_day, 'Test late arrival');
    if not exists (
      select 1 from public.hr_attendance_correction_requests review
      where review.attendance_id = late_attendance_id and review.employee_record_id = employee_id
        and review.work_date = attendance_day and review.request_kind = 'late_review'
        and review.status = 'pending'
    ) then
      raise exception 'A pending request linked to the original attendance is required for %', base_role;
    end if;
    if (select role from public.profiles where id = account_id) is distinct from base_role then
      raise exception 'Requesting late review changed the account role';
    end if;
  end loop;
end $$;

rollback;
