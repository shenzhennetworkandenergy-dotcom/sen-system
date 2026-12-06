begin;

select set_config('request.jwt.claims','{"role":"service_role"}',true);

create function pg_temp.assert_recipient(payroll_id uuid, expected text, description text)
returns void language plpgsql as $$
declare
  actual text;
begin
  select recipient into actual from public.payroll_voucher_whatsapp_recipient(payroll_id);
  if actual is distinct from expected then
    raise exception 'Payroll WhatsApp recipient test failed: %', description;
  end if;
end;
$$;

do $$
declare
  employee_profile uuid := gen_random_uuid();
  customer_profile uuid := gen_random_uuid();
  other_profile uuid := gen_random_uuid();
  employee_id uuid;
  other_employee_id uuid;
  payroll_id uuid;
  personal_number constant text := '8801700000121';
  account_number constant text := '8801700000122';
begin
  insert into auth.users(id, email, raw_user_meta_data)
    select id, id::text || '@test.invalid', '{"full_name":"Synthetic payroll recipient"}'::jsonb
    from unnest(array[employee_profile, customer_profile, other_profile]) as id;

  insert into public.profiles(id, email, full_name, role, status, phone)
  values
    (employee_profile, employee_profile || '@test.invalid', 'Payroll recipient', 'admin', 'active', account_number),
    (customer_profile, customer_profile || '@test.invalid', 'Matching User', 'customer', 'active', '01700 000121'),
    (other_profile, other_profile || '@test.invalid', 'Other employee', 'employee', 'active', null)
  on conflict (id) do update set role=excluded.role, status=excluded.status, phone=excluded.phone;

  insert into public.hr_employee_records(profile_id, employee_number, job_title, hire_date, base_salary)
    values(employee_profile, 'TEST-' || employee_profile, 'Test', '2026-01-01', 30000) returning id into employee_id;
  insert into public.hr_employee_records(profile_id, employee_number, job_title, hire_date)
    values(other_profile, 'TEST-' || other_profile, 'Test', '2026-01-01') returning id into other_employee_id;
  payroll_id := public.save_hr_payroll_draft_v1(employee_profile, employee_id,
    '2026-11-01','2026-11-30',30000,0,0,0,'BDT','2026-12-05',true,null);
  insert into public.hr_employee_profiles(employee_record_id, personal_phone)
    values(employee_id, '+880 1700-000121');

  perform pg_temp.assert_recipient(payroll_id, personal_number, 'HR number wins even when another User has it');

  insert into public.hr_employee_profiles(employee_record_id, personal_phone)
    values(other_employee_id, personal_number);
  perform pg_temp.assert_recipient(payroll_id, null, 'shared HR phone between two employees is ambiguous');

  update public.hr_employee_profiles set personal_phone='123' where employee_record_id=employee_id;
  perform pg_temp.assert_recipient(payroll_id, null, 'invalid HR phone does not silently fall back');

  update public.hr_employee_profiles set personal_phone=' ' where employee_record_id=employee_id;
  perform pg_temp.assert_recipient(payroll_id, account_number, 'blank HR phone falls back to the linked User');

  update public.profiles set phone=account_number where id=customer_profile;
  perform pg_temp.assert_recipient(payroll_id, null, 'shared fallback phone still requires a number in HR');

  if has_function_privilege('authenticated','public.payroll_voucher_whatsapp_recipient(uuid)','execute')
    or not has_function_privilege('service_role','public.payroll_voucher_whatsapp_recipient(uuid)','execute') then
    raise exception 'Payroll WhatsApp recipient grants changed';
  end if;
end;
$$;

rollback;
