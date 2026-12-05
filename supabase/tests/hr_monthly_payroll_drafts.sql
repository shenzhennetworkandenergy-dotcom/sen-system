begin;

select set_config('request.jwt.claims','{"role":"service_role"}',true);

create function pg_temp.assert_payroll(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'Monthly payroll test failed: %', label; end if;
end $$;

do $$
declare
  admin_id uuid := gen_random_uuid();
  employee_profile uuid := gen_random_uuid();
  review_profile uuid := gen_random_uuid();
  inactive_profile uuid := gen_random_uuid();
  employee_id uuid;
  review_id uuid;
  inactive_id uuid;
  payroll_id uuid;
  loan_id uuid;
  generated jsonb;
  balance numeric;
  marks bigint;
begin
  insert into auth.users(id,email,raw_user_meta_data)
    select id,id::text||'@test.invalid','{"full_name":"Synthetic payroll test"}'::jsonb
    from unnest(array[admin_id,employee_profile,review_profile,inactive_profile]) as id;
  update public.profiles set role='admin',status='active' where id=admin_id;
  update public.profiles set role='employee',status='active'
    where id in (employee_profile,review_profile,inactive_profile);

  insert into public.hr_employee_records(profile_id,employee_number,job_title,hire_date,base_salary)
    values(employee_profile,'TEST-PAY-'||employee_profile::text,'Test','2024-02-01',30000)
    returning id into employee_id;
  insert into public.hr_employee_records(profile_id,employee_number,job_title,hire_date,base_salary)
    values(review_profile,'TEST-PAY-'||review_profile::text,'Test','2024-02-01',null)
    returning id into review_id;
  insert into public.hr_employee_records(profile_id,employee_number,job_title,hire_date,base_salary,employment_status)
    values(inactive_profile,'TEST-PAY-'||inactive_profile::text,'Test','2024-02-01',30000,'probation')
    returning id into inactive_id;

  perform pg_temp.assert_payroll(not has_function_privilege('authenticated','public.generate_hr_monthly_payroll_v1(uuid,date)','execute'),
    'staff cannot call generation directly');
  perform pg_temp.assert_payroll(not has_function_privilege('service_role','public.generate_hr_monthly_payroll_at_v1(uuid,date,timestamptz)','execute'),
    'service caller cannot override clock');
  perform pg_temp.assert_payroll(public.generate_hr_monthly_payroll_at_v1(admin_id,'2024-03-05','2024-03-04 17:59:59+00')->>'status'='not_due',
    'run is blocked before the fifth in Dhaka');
  perform pg_temp.assert_payroll(public.generate_hr_monthly_payroll_at_v1(admin_id,'2024-04-05','2024-03-04 18:00:00+00')->>'status'='not_due',
    'run is blocked before the first enabled cycle');

  insert into public.receivable_accounts(
    receivable_number,category,borrower_type,employee_record_id,borrower_display_name_snapshot,requested_amount,original_amount,
    operation_id,operation_hash,currency,status,installment_count,installment_amount,first_due_date,default_repayment_method,created_by
  ) values (
    'TEST-PAY-LOAN-'||gen_random_uuid(),'employee_loan','employee',employee_id,'Synthetic payroll test',10000,10000,
    gen_random_uuid(),repeat('b',32),'BDT','requested',2,5000,'2024-02-01','salary_deduction',admin_id
  ) returning id into loan_id;
  perform public.rebuild_receivable_installments(loan_id,10000,2,5000,'2024-02-01',admin_id);
  update public.receivable_accounts set status='approved',approved_amount=10000,approved_by=admin_id,approved_at=now() where id=loan_id;
  perform public.confirm_receivable_disbursement(admin_id,loan_id,gen_random_uuid(),10000,'2024-01-15','bank','Synthetic disposable payroll test');

  generated := public.generate_hr_monthly_payroll_at_v1(admin_id,'2024-03-05','2024-03-04 18:00:00+00');
  perform pg_temp.assert_payroll(generated->>'period_start'='2024-02-01','the fifth generates the preceding salary month');
  select p.id into strict payroll_id from public.hr_payroll_records p where p.employee_record_id=employee_id;
  perform pg_temp.assert_payroll((select period_end='2024-02-29' and payment_effective_date='2024-03-05'
    and status='draft' and deductions=5000 and net_pay=25000 from public.hr_payroll_records where id=payroll_id),
    'leap month draft reserves only the oldest of two due installments');
  perform pg_temp.assert_payroll(exists(select 1 from public.hr_monthly_payroll_runs r
    cross join lateral jsonb_array_elements(r.outcomes) item
    where r.period_start='2024-02-01' and item->>'employee_id'=review_id::text and item->>'status'='needs_review'),
    'missing salary routed to manual review');
  perform pg_temp.assert_payroll(not exists(select 1 from public.hr_payroll_records where employee_record_id=inactive_id),
    'non-active employee is excluded');

  perform pg_temp.assert_payroll(public.generate_hr_monthly_payroll_at_v1(admin_id,'2024-03-05','2024-03-06 01:00:00+06')->>'status'='already_completed',
    'a later scheduled invocation does not regenerate the cycle');
  perform pg_temp.assert_payroll(public.receivable_current_outstanding(loan_id)=10000,'drafting leaves the loan outstanding');
  perform public.save_hr_payroll_draft_v1(admin_id,employee_id,'2024-02-01','2024-02-29',30000,1500,2000,0,'BDT','2024-03-05',true,
    'Synthetic approved extra earnings',payroll_id,(select updated_at from public.hr_payroll_records where id=payroll_id));
  perform pg_temp.assert_payroll((select net_pay=28500 and deductions=5000 from public.hr_payroll_records where id=payroll_id),
    'allowance and bonus update net salary without duplicating the loan deduction');
  perform public.confirm_hr_payroll_approval_v1(admin_id,payroll_id,'2024-03-05',true,
    (select updated_at from public.hr_payroll_records where id=payroll_id));
  perform pg_temp.assert_payroll(public.receivable_current_outstanding(loan_id)=10000,'approval leaves the loan outstanding');

  perform public.mark_hr_payroll_paid_with_receivables(admin_id,payroll_id,gen_random_uuid());
  perform public.mark_hr_payroll_paid_with_receivables(admin_id,payroll_id,gen_random_uuid());
  select public.receivable_current_outstanding(loan_id),count(*) into balance,marks
    from public.receivable_transactions t where t.receivable_account_id=loan_id and t.payroll_record_id=payroll_id;
  perform pg_temp.assert_payroll(balance=5000 and marks=1,'Mark paid posts repayment exactly once');
  perform pg_temp.assert_payroll((select installment_status='paid' and remaining_amount=0
    from public.receivable_installment_status_v where receivable_account_id=loan_id and installment_number=1),
    'posted deduction clears the overdue installment');
end $$;

rollback;
