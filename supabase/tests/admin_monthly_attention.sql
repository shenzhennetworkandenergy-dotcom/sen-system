-- Run in the disposable local Supabase database. All data rolls back.
begin;
set local request.jwt.claim.role = 'service_role';
do $test$
declare
  actor uuid := gen_random_uuid();
  staff uuid := gen_random_uuid();
  missing uuid := gen_random_uuid();
  emp uuid;
  review_emp uuid;
  charity uuid := gen_random_uuid();
  site uuid := gen_random_uuid();
  cycle date := date_trunc('month', now() at time zone 'Asia/Dhaka')::date;
  salary date := (cycle - interval '1 month')::date;
  before_counts jsonb := public.admin_monthly_work_counts();
  response jsonb;
  draft uuid;
  c uuid;
  t timestamptz := cycle::timestamp at time zone 'Asia/Dhaka';
begin
  if has_function_privilege('authenticated','public.admin_monthly_work_counts()','EXECUTE')
    or has_function_privilege('service_role','public.prepare_monthly_expenses_at_v1(uuid,timestamptz)','EXECUTE')
    or has_function_privilege('anon','public.prepare_monthly_expenses_v1(uuid)','EXECUTE')
    or has_function_privilege('authenticated','public.complete_payroll_exception_v1(uuid,date,uuid,text)','EXECUTE')
    or has_table_privilege('authenticated','public.pending_monthly_payroll_reviews','SELECT')
  then raise exception 'Unexpected client grant'; end if;
  insert into auth.users(id,email,raw_user_meta_data)
    select id,id::text||'@example.test',jsonb_build_object('full_name',label)
    from (values (actor,'Preview scheduler'),(staff,'Rafi Ahmed'),(missing,'Nadia Rahman')) x(id,label);
  update public.profiles set role='admin', status='active' where id=actor;
  update public.profiles set role='employee', status='active' where id in (staff,missing);
  insert into public.hr_employee_records(profile_id,employee_number,job_title,hire_date,base_salary)
    values(staff,'QA-'||left(staff::text,6),'Operations',salary,30000) returning id into emp;
  insert into public.hr_employee_records(profile_id,employee_number,job_title,hire_date,base_salary)
    values(missing,'QA-'||left(missing::text,6),'Sales',salary,null) returning id into review_emp;
  insert into public.hr_attendance(employee_record_id,work_date,status,check_in,check_out,scheduled_weekly_off,minutes_late)
    values(emp,cycle-4,'late',((cycle-4)+time '10:20') at time zone 'Asia/Dhaka',((cycle-4)+time '18:00') at time zone 'Asia/Dhaka',false,20),
          (emp,cycle-3,'present',((cycle-3)+time '09:10') at time zone 'Asia/Dhaka',((cycle-3)+time '18:00') at time zone 'Asia/Dhaka',true,0);
  perform public.hr_request_late_review(staff,cycle-4,'Traffic delay on the way to the office.');
  insert into public.warehouses(id,code,name,country_code,country_name,address)
    values(site,'QA'||left(site::text,6),'Dhaka Warehouse · Demo','BD','Bangladesh','Dhaka');
  insert into public.warehouse_expense_templates(warehouse_id,payee_organization,default_rent_amount)
    values(site,'Dhaka Office · Demo',25000);
  insert into public.donation_beneficiaries(id,name,beneficiary_type,monthly_support_enabled,default_monthly_amount,reminder_day_of_month,support_start_date)
    values(charity,'Education Fund · Demo','INSTITUTION',true,12000,1,cycle);
  if (public.admin_monthly_work_counts()->>'attendance')::int<>(before_counts->>'attendance')::int+2 then raise exception 'Attendance pending count'; end if;
  response:=public.prepare_monthly_expenses_at_v1(actor,t);
  if response->>'support_month'<>cycle::text or response->>'warehouse_month'<>salary::text then raise exception 'First of month in Dhaka'; end if;
  if not exists(select from public.warehouse_expense_vouchers where warehouse_id=site and voucher_month=salary and status='draft' and total_amount=25000)
    or not exists(select from public.donation_monthly_support where beneficiary_id=charity and support_month=cycle and status='PENDING' and amount=12000)
    then raise exception 'Missing scheduled drafts'; end if;
  if (public.admin_monthly_work_counts()->>'donation-expenses')::int<>(before_counts->>'donation-expenses')::int+1
    or (public.admin_monthly_work_counts()->>'warehouse-expenses')::int<>(before_counts->>'warehouse-expenses')::int+1
    then raise exception 'Expense counts'; end if;
  if public.generate_hr_monthly_payroll_at_v1(actor,cycle+4,t+interval '4 days -1 second')->>'status'<>'not_due' then raise exception 'Early payroll'; end if;
  -- Exercise both approvals and make sure their effect reaches the dashboard.
  select id into c from public.hr_attendance_correction_requests where employee_record_id=emp and request_kind='late_review';
  perform public.hr_review_attendance_correction(actor,c,'approved','Reviewed the employee explanation');
  if (public.admin_monthly_work_counts()->>'attendance')::int<>(before_counts->>'attendance')::int+1 then raise exception 'Late review not cleared'; end if;
  perform public.approve_hr_weekend_overtime(actor,emp,cycle-3);
  if public.admin_monthly_work_counts()->'attendance'<>before_counts->'attendance' then raise exception 'Weekend approval not cleared'; end if;
  response:=public.generate_hr_monthly_payroll_at_v1(actor,cycle+4,t+interval '4 days');
  select id into draft from public.hr_payroll_records where employee_record_id=emp and period_start=salary and period_end=cycle-1 and status='draft'
    and payment_effective_date=cycle+4 and base_salary=30000;
  if draft is null then raise exception 'Missing previous month draft'; end if;
  if not exists(select from public.pending_monthly_payroll_reviews where employee_record_id=review_emp and period_start=salary)
    or (public.admin_monthly_work_counts()->>'payroll')::int<>(before_counts->>'payroll')::int+2 then raise exception 'Review and draft missing'; end if;
  perform public.complete_payroll_exception_v1(actor, salary,review_emp,'No salary due this month. Verified by admin.');
  perform public.confirm_hr_payroll_approval_v1(actor,draft,cycle+4,true,(select updated_at from public.hr_payroll_records where id=draft));
  if not exists(select from public.hr_payroll_records where id=draft and status='approved' and paid_at is null) then raise exception 'Approval must not pay'; end if;
  perform public.skip_donation_monthly_support_reminder((select id from public.donation_monthly_support where beneficiary_id=charity and support_month=cycle),actor,'Reviewed by admin');
  update public.warehouse_expense_vouchers set status='paid',electricity_amount=750,payment_date=cycle where warehouse_id=site and voucher_month=salary;
  response:=public.prepare_monthly_expenses_at_v1(actor,t+interval '5 days');
  if (response->>'supports')::int<>0 or (response->>'vouchers')::int<>0 or
    not exists(select from public.warehouse_expense_vouchers where warehouse_id=site and voucher_month=salary and total_amount=25750 and status='paid')
    or public.generate_hr_monthly_payroll_at_v1(actor,cycle+4,t+interval '5 days')->>'status'<>'already_completed'
    then raise exception 'Retry overwrote decisions'; end if;
  if public.admin_monthly_work_counts()<>before_counts then raise exception 'Badge did not clear'; end if;
  -- A saved payment draft is still work. Only completing it clears the reminder.
  charity := gen_random_uuid();
  insert into public.donation_beneficiaries(id,name,beneficiary_type,monthly_support_enabled,default_monthly_amount,reminder_day_of_month,support_start_date)
    values(charity,'Second demo fund','INSTITUTION',true,5000,12,cycle);
  perform public.prepare_monthly_expenses_at_v1(actor,t);
  draft := public.create_donation_expense(charity,
    (select id from public.donation_expense_categories where is_active limit 1),5000,cycle,
    (select id from public.donation_payment_methods where is_active limit 1),null,'Monthly support',null,
    (select id from public.donation_monthly_support where beneficiary_id=charity and support_month=cycle),actor);
  if (public.admin_monthly_work_counts()->>'donation-expenses')::int<>(before_counts->>'donation-expenses')::int+1
    then raise exception 'Payment draft must remain pending'; end if;
  perform public.advance_donation_expense_status(draft,'COMPLETED',actor);
  if public.admin_monthly_work_counts()<>before_counts then raise exception 'Completed payment not cleared'; end if;
  response:=public.prepare_monthly_expenses_at_v1(actor,'2026-12-31 18:00:00Z');
  if response->>'support_month'<>'2027-01-01' or response->>'warehouse_month'<>'2026-12-01' then raise exception 'Year rollover'; end if;
end $test$;
rollback;
