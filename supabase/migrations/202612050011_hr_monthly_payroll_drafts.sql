begin;

create table public.hr_monthly_payroll_runs (
  period_start date primary key,
  scheduled_for date not null unique,
  completed_at timestamptz not null,
  generated_by uuid references public.profiles(id) on delete set null,
  outcomes jsonb not null check (jsonb_typeof(outcomes) = 'array')
);

alter table public.hr_monthly_payroll_runs enable row level security;
revoke all on table public.hr_monthly_payroll_runs from public, anon, authenticated, service_role;
grant select on table public.hr_monthly_payroll_runs to service_role;

-- The clock-injected implementation is owner-only. The scheduled caller uses
-- the live clock and the first approved payment cycle through the wrapper.
create function public.generate_hr_monthly_payroll_at_v1(
  actor_profile_id uuid, first_payroll_date date, run_at timestamptz
) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
  business_date date := (run_at at time zone 'Asia/Dhaka')::date;
  pay_date date := date_trunc('month', business_date::timestamp)::date + 4;
  salary_start date := (date_trunc('month', business_date::timestamp) - interval '1 month')::date;
  salary_end date := pay_date - 5;
  employee public.hr_employee_records%rowtype;
  existing_payroll public.hr_payroll_records%rowtype;
  previous_run public.hr_monthly_payroll_runs%rowtype;
  autofill jsonb;
  outcomes jsonb := '[]'::jsonb;
  outcome text;
  reason text;
  payroll_id uuid;
begin
  perform public.assert_hr_admin(actor_profile_id);
  if first_payroll_date is null or not isfinite(first_payroll_date)
     or extract(day from first_payroll_date) <> 5 then
    raise exception 'Configure the fifth of the first approved payroll cycle';
  end if;
  if run_at is null or not isfinite(run_at) then raise exception 'Invalid payroll job clock'; end if;
  if business_date < pay_date or pay_date < first_payroll_date then
    return jsonb_build_object('status', 'not_due');
  end if;

  -- The cycle lock prevents concurrent launches. Employee locks use the same
  -- order of operations as individual draft saves, edits and payment posting.
  perform pg_advisory_xact_lock(48893052, salary_start - date '2000-01-01');
  select * into previous_run from public.hr_monthly_payroll_runs where period_start = salary_start;
  if found then
    return jsonb_build_object('status', 'already_completed', 'period_start', salary_start);
  end if;

  for employee in
    select * from public.hr_employee_records
    where employment_status = 'active' and archived_at is null
    order by id for update
  loop
    payroll_id := null;
    reason := null;
    outcome := 'needs_review';
    select * into existing_payroll from public.hr_payroll_records
    where employee_record_id = employee.id and status <> 'cancelled'
      and daterange(period_start, period_end, '[]') && daterange(salary_start, salary_end, '[]')
    order by period_start, id limit 1;

    if found then
      payroll_id := existing_payroll.id;
      if existing_payroll.period_start = salary_start and existing_payroll.period_end = salary_end then
        outcome := 'existing';
      else
        reason := 'A payroll record already overlaps this salary period.';
      end if;
    elsif employee.hire_date > salary_end then
      continue; -- Employed after the salary period.
    elsif employee.termination_date is not null and employee.termination_date < salary_end then
      reason := 'Review the employment end date and final salary.';
    else
      autofill := public.hr_payroll_autofill_v1(actor_profile_id, employee.id);
      reason := coalesce(autofill->>'salary_review', autofill->>'review_reason');
      if reason is null and (autofill->>'period_start')::date is distinct from salary_start then
        reason := 'Review earlier salary coverage before generating this month.';
      end if;

      if reason is null then
        begin
          payroll_id := public.save_hr_payroll_draft_v1(
            actor_profile_id, employee.id, salary_start, salary_end, employee.base_salary,
            0, 0, 0, employee.salary_currency, pay_date, true,
            'Scheduled draft for admin review. Confirm the proposed payment date at approval.'
          );
          outcome := 'generated';
        exception when raise_exception then
          if sqlerrm = 'Deductions cannot make net salary negative' then
            reason := 'Scheduled loan deductions exceed base salary. Review this payroll.';
          else
            raise;
          end if;
        end;
      end if;
    end if;
    outcomes := outcomes || jsonb_build_array(jsonb_build_object(
      'employee_id', employee.id, 'payroll_id', payroll_id, 'status', outcome, 'reason', reason
    ));
  end loop;

  insert into public.hr_monthly_payroll_runs(period_start, scheduled_for, completed_at, generated_by, outcomes)
    values (salary_start, pay_date, clock_timestamp(), actor_profile_id, outcomes);

  insert into public.audit_logs(actor_id, actor_role, action, module, entity_type, entity_id, description, metadata)
    values (actor_profile_id, 'admin', 'hr.monthly_payroll_generated', 'hr', 'hr_monthly_payroll_run', salary_start::text,
      'Scheduled payroll drafted for administrator review.',
      jsonb_build_object('salary_period', salary_start, 'proposed_payment_date', pay_date, 'reviewed_employees', jsonb_array_length(outcomes)));

  return jsonb_build_object('status', 'completed', 'period_start', salary_start, 'reviewed_employees', jsonb_array_length(outcomes));
end $$;

create function public.generate_hr_monthly_payroll_v1(actor_profile_id uuid, first_payroll_date date)
returns jsonb language sql volatile security definer set search_path='' as $$
  select public.generate_hr_monthly_payroll_at_v1(actor_profile_id, first_payroll_date, statement_timestamp());
$$;

revoke all on function public.generate_hr_monthly_payroll_at_v1(uuid,date,timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.generate_hr_monthly_payroll_v1(uuid,date) from public, anon, authenticated, service_role;
grant execute on function public.generate_hr_monthly_payroll_v1(uuid,date) to service_role;

select pg_notify('pgrst', 'reload schema');
commit;
