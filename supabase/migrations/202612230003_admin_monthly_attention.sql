begin;

-- The same hourly Dhaka scheduler calls this separately from payroll. Retries
-- fill missing items only, including after a short outage or template change.
create function public.prepare_monthly_expenses_at_v1(actor_profile_id uuid, run_at timestamptz)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  this_month date := date_trunc('month',run_at at time zone 'Asia/Dhaka')::date;
  previous_month date := (this_month - interval '1 month')::date;
  supports integer;
  vouchers integer;
begin
  perform public.assert_hr_admin(actor_profile_id);
  if run_at is null or not isfinite(run_at) then raise exception 'Invalid monthly job clock'; end if;
  perform pg_advisory_xact_lock(48893053, this_month - date '2000-01-01');
  supports := public.ensure_donation_monthly_support_reminders(this_month);

  -- Only rent is a configured fixed charge. Variable expenses stay editable.
  insert into public.warehouse_expense_vouchers(
    warehouse_id,template_id,voucher_month,payee_organization,contact_person,payee_address,payee_phone,
    rent_amount,status,created_by,updated_by)
  select t.warehouse_id,t.id,previous_month,t.payee_organization,t.contact_person,t.payee_address,
    t.payee_phone,t.default_rent_amount,'draft',actor_profile_id,actor_profile_id
  from public.warehouse_expense_templates t
  join public.warehouses w on w.id=t.warehouse_id
  where t.is_active and w.is_active
  on conflict (warehouse_id,voucher_month) do nothing;
  get diagnostics vouchers = row_count;
  if supports + vouchers > 0 then
    insert into public.audit_logs(actor_id,actor_role,action,module,entity_type,entity_id,description,metadata)
    values(actor_profile_id,'admin','monthly.prepared','administration','monthly_preparation',this_month::text,
      'Prepared monthly charity reminders and warehouse drafts.',
      jsonb_build_object('supports',supports,'warehouse_month',previous_month,'vouchers',vouchers));
  end if;
  return jsonb_build_object('support_month',this_month,'supports',supports,
    'warehouse_month',previous_month,'vouchers',vouchers);
end $$;

create function public.prepare_monthly_expenses_v1(actor_profile_id uuid)
returns jsonb language sql security definer set search_path='' as $$
  select public.prepare_monthly_expenses_at_v1(actor_profile_id,statement_timestamp());
$$;
revoke all on function public.prepare_monthly_expenses_at_v1(uuid,timestamptz) from public,anon,authenticated,service_role;
revoke all on function public.prepare_monthly_expenses_v1(uuid) from public,anon,authenticated;
grant execute on function public.prepare_monthly_expenses_v1(uuid) to service_role;

-- Payroll runs are immutable snapshots. Track explicitly resolved exceptions
-- separately so a missing salary is never silently treated as zero or paid.
create table public.hr_monthly_payroll_reviews (
  period_start date not null references public.hr_monthly_payroll_runs(period_start),
  employee_record_id uuid not null references public.hr_employee_records(id),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz not null default now(),
  note text not null check(length(trim(note)) between 1 and 500),
  primary key(period_start, employee_record_id)
);
alter table public.hr_monthly_payroll_reviews enable row level security;
revoke all on public.hr_monthly_payroll_reviews from public,anon,authenticated,service_role;

create view public.pending_monthly_payroll_reviews as
  select r.period_start, e.id as employee_record_id, e.employee_number, p.full_name,
    item.reason
  from public.hr_monthly_payroll_runs r
  cross join lateral jsonb_to_recordset(r.outcomes) item(employee_id uuid, status text, reason text)
  join public.hr_employee_records e on e.id=item.employee_id
  join public.profiles p on p.id=e.profile_id
  where item.status='needs_review' and e.archived_at is null
    and not exists(select from public.hr_monthly_payroll_reviews v
      where v.period_start=r.period_start and v.employee_record_id=e.id)
    and not exists(select from public.hr_payroll_records pr
      where pr.employee_record_id=e.id and pr.status in ('draft','approved','paid')
        and pr.period_start >= r.period_start
        and pr.period_end < (r.period_start + interval '1 month')
        and pr.period_start <= greatest(r.period_start,e.hire_date)
        and pr.period_end >= least((r.period_start + interval '1 month')::date-1,e.termination_date));
revoke all on public.pending_monthly_payroll_reviews from public,anon,authenticated;
grant select on public.pending_monthly_payroll_reviews to service_role;

create function public.complete_payroll_exception_v1(actor_profile_id uuid, salary_month date, employee_id uuid, review_note text)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform public.assert_hr_admin(actor_profile_id);
  if not exists(select from public.pending_monthly_payroll_reviews where period_start=salary_month and employee_record_id=employee_id)
    then raise exception 'Review no longer open'; end if;
  insert into public.hr_monthly_payroll_reviews(period_start,employee_record_id,reviewed_by,note)
    values(salary_month,employee_id,actor_profile_id,trim(review_note));
  insert into public.audit_logs(actor_id,actor_role,action,module,entity_type,entity_id,description,metadata)
    values(actor_profile_id,'admin','hr.payroll_exception_reviewed','hr','hr_monthly_payroll_run',salary_month::text,
      'Admin completed a payroll exception review without changing payment status.',jsonb_build_object('employee_id',employee_id));
end $$;
revoke all on function public.complete_payroll_exception_v1(uuid,date,uuid,text) from public,anon,authenticated;
grant execute on function public.complete_payroll_exception_v1(uuid,date,uuid,text) to service_role;

-- Keep the attendance list and count on the same eligibility rules without the old 100-row cap.
create or replace function public.hr_pending_weekend_duty()
returns table(employee_record_id uuid, work_date date, check_in timestamptz, timezone text,
  employee_number text, full_name text)
language sql stable set search_path='' as $$
  select attendance.employee_record_id,attendance.work_date,attendance.check_in,attendance.timezone,
    employee.employee_number,profile.full_name
  from public.hr_attendance attendance
  join public.hr_employee_records employee on employee.id=attendance.employee_record_id and employee.archived_at is null
  join public.profiles profile on profile.id=employee.profile_id
  left join public.hr_employee_work_schedules schedule on schedule.employee_record_id=employee.id
    and schedule.weekday=extract(dow from attendance.work_date)
  where attendance.check_in is not null
    and coalesce(attendance.scheduled_weekly_off,not schedule.is_working,false)
    and attendance.status in ('present','late','half_day','remote','overtime','holiday_overtime')
    and attendance.work_date<=timezone(attendance.timezone,now())::date
    and not exists(select 1 from public.hr_weekend_overtime approved
      where approved.employee_record_id=employee.id and approved.work_date=attendance.work_date)
    and not exists(select 1 from public.hr_payroll_records payroll
      where payroll.employee_record_id=employee.id and payroll.status in ('approved','paid')
        and attendance.work_date between payroll.period_start and payroll.period_end)
  order by attendance.work_date desc,employee.employee_number;
$$;

-- Counts only. No writes when opening the dashboard. Show all open support
-- months, keeping the configured due day for display on each reminder.
create function public.admin_monthly_work_counts()
returns jsonb language sql stable security definer set search_path='' as $$
  with cycle as (select date_trunc('month',statement_timestamp() at time zone 'Asia/Dhaka')::date as m)
  select jsonb_build_object(
    'attendance', (select count(*) from public.hr_pending_weekend_duty()) +
      (select count(*) from public.hr_attendance_correction_requests where request_kind='late_review' and status='pending'),
    'payroll', (select count(*) from public.hr_payroll_records where status='draft') +
      (select count(*) from public.pending_monthly_payroll_reviews),
    'warehouse-expenses', (select count(*) from public.warehouse_expense_vouchers where status='draft'),
    'donation-expenses', (select count(*) from public.donation_monthly_support where status='PENDING' and support_month<=cycle.m) +
      (select count(*) from public.donation_beneficiaries b where b.is_active and b.monthly_support_enabled
        and b.support_start_date < cycle.m + interval '1 month' and (b.support_end_date is null or b.support_end_date>=cycle.m)
        and not exists(select from public.donation_monthly_support s where s.beneficiary_id=b.id and s.support_month=cycle.m))
  ) from cycle;
$$;
revoke all on function public.admin_monthly_work_counts() from public,anon,authenticated;
grant execute on function public.admin_monthly_work_counts() to service_role;
notify pgrst, 'reload schema';
commit;
