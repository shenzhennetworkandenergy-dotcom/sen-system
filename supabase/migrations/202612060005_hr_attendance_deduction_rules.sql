begin;

create table public.hr_attendance_deduction_rules (
  employee_record_id uuid not null references public.hr_employee_records(id),
  effective_from date not null check (isfinite(effective_from) and extract(day from effective_from)=1),
  currency text not null check(currency ~ '^[A-Z]{3}$'),
  late_every integer,
  late_mode text not null check(late_mode in ('none','fixed','daily_rate')),
  late_amount numeric(16,2),
  absence_mode text not null check(absence_mode in ('none','fixed','daily_rate')),
  absence_amount numeric(16,2),
  updated_by uuid not null references public.profiles(id),
  updated_at timestamptz not null default now(),
  primary key(employee_record_id,effective_from),
  check ((late_mode='none' and late_every is null) or (late_mode<>'none' and late_every is not null and late_every>0)),
  check ((late_mode='fixed' and late_amount is not null and late_amount>0) or (late_mode<>'fixed' and late_amount is null)),
  check ((absence_mode='fixed' and absence_amount is not null and absence_amount>0) or (absence_mode<>'fixed' and absence_amount is null))
);

alter table public.hr_attendance_deduction_rules enable row level security;
revoke all on public.hr_attendance_deduction_rules from public, anon, authenticated, service_role;
grant select on public.hr_attendance_deduction_rules to service_role;
alter table public.hr_payroll_records add column attendance_rule_snapshot jsonb
  check(attendance_rule_snapshot is null or jsonb_typeof(attendance_rule_snapshot)='object');

create function public.save_hr_attendance_deduction_rule(actor_profile_id uuid, requested_employee_id uuid,
  requested_month date, requested_late_every integer, requested_late_mode text, requested_late_amount numeric,
  requested_absence_mode text, requested_absence_amount numeric)
returns void language plpgsql volatile security definer set search_path='' as $$
declare enrolled_currency text; before_rule jsonb; after_rule jsonb;
begin
  perform public.assert_hr_admin(actor_profile_id);
  select salary_currency into enrolled_currency from public.hr_employee_records
    where id=requested_employee_id and archived_at is null for update;
  if enrolled_currency is null then raise exception 'Choose an employee with an enrolled salary currency'; end if;
  if requested_month is null or not isfinite(requested_month) or extract(day from requested_month)<>1
    or requested_late_mode is null or requested_late_mode not in ('none','fixed','daily_rate')
    or requested_absence_mode is null or requested_absence_mode not in ('none','fixed','daily_rate')
    or (requested_late_mode<>'none' and (requested_late_every is null or requested_late_every<1))
    or (requested_late_mode='fixed' and (requested_late_amount is null or not
      (requested_late_amount>0 and requested_late_amount<1e14 and requested_late_amount=round(requested_late_amount,2))))
    or (requested_absence_mode='fixed' and (requested_absence_amount is null or not
      (requested_absence_amount>0 and requested_absence_amount<1e14 and requested_absence_amount=round(requested_absence_amount,2))))
  then raise exception 'Choose a salary month and enter valid attendance deduction rules'; end if;

  select to_jsonb(rule) into before_rule from public.hr_attendance_deduction_rules rule
    where employee_record_id=requested_employee_id and effective_from=requested_month;
  insert into public.hr_attendance_deduction_rules as rule
    (employee_record_id,effective_from,currency,late_every,late_mode,late_amount,absence_mode,absence_amount,updated_by)
  values(requested_employee_id,requested_month,enrolled_currency,
    case when requested_late_mode<>'none' then requested_late_every end,requested_late_mode,
    case when requested_late_mode='fixed' then requested_late_amount end,requested_absence_mode,
    case when requested_absence_mode='fixed' then requested_absence_amount end,actor_profile_id)
  on conflict (employee_record_id,effective_from) do update set currency=excluded.currency,late_every=excluded.late_every,
    late_mode=excluded.late_mode,late_amount=excluded.late_amount,absence_mode=excluded.absence_mode,
    absence_amount=excluded.absence_amount,updated_by=excluded.updated_by,updated_at=clock_timestamp()
  returning to_jsonb(rule) into after_rule;
  insert into public.audit_logs(actor_id,actor_role,action,module,entity_type,entity_id,description,old_values,new_values)
    values(actor_profile_id,'admin','hr.attendance_deduction_rule_saved','hr','hr_employee_record',requested_employee_id::text,
      'Employee payroll attendance deduction rule saved.',before_rule,after_rule);
end $$;

create function public.compute_hr_payroll_attendance_period(requested_employee_id uuid, requested_start date, requested_end date, as_of timestamptz)
returns jsonb language sql stable set search_path='' as $$
  with attendance_days as (
    select day.work_date::date as work_date,
      case when approved_overtime.work_date is not null then false
        else coalesce(not attendance.scheduled_weekly_off,schedule.is_working) end as is_working,
      attendance.status,
      timezone(coalesce(schedule.timezone,'Asia/Dhaka'),as_of)::date as today,
      coalesce(attendance.status in ('present','late','half_day','remote','overtime','holiday_overtime'),false) as worked,
      attendance.check_in is not null as punched,
      coalesce(attendance.status='late' or attendance.check_in_variance_minutes>
        coalesce((select late_grace_minutes from public.hr_settings where id),0),false)
      and not exists (
        select 1 from public.hr_attendance_correction_requests review
        where review.attendance_id=attendance.id and review.employee_record_id=employee.id and review.request_kind='late_review' and review.status='approved'
      ) as late,
      exists (select 1 from public.hr_attendance_correction_requests review
        where review.attendance_id=attendance.id and review.employee_record_id=employee.id
          and review.request_kind='late_review' and review.status='pending') as pending_late_review,
      approved_overtime.work_date is not null as weekend_approved,
      coalesce(attendance.status='leave',false) or exists (
        select 1 from public.hr_leave_requests leave_request
        where leave_request.employee_record_id=employee.id and leave_request.status='approved'
          and day.work_date::date between leave_request.start_date and leave_request.end_date
      ) as on_leave
    from public.hr_employee_records employee

    cross join lateral generate_series(
      greatest(requested_start,coalesce(employee.hire_date,requested_start))::timestamp,
      least(requested_end,coalesce(employee.termination_date,requested_end))::timestamp,
      interval '1 day'
    ) day(work_date)
    left join public.hr_employee_work_schedules schedule
      on schedule.employee_record_id=employee.id and schedule.weekday=extract(dow from day.work_date)
    left join public.hr_attendance attendance
      on attendance.employee_record_id=employee.id and attendance.work_date=day.work_date::date
    left join public.hr_weekend_overtime approved_overtime
      on approved_overtime.employee_record_id=employee.id and approved_overtime.work_date=day.work_date::date and approved_overtime.duty_kind='weekly_off'
    where employee.id=requested_employee_id
  )
  select jsonb_build_object(
    'schedule_complete', count(*)>0 and count(*) filter (where is_working is null)=0,
    'working_days', count(*) filter (where is_working and status is distinct from 'holiday'),
    'regular_duty_days', count(*) filter (where is_working and worked and work_date<=today),
    'weekly_off_days', count(*) filter (where not is_working),
    'weekly_off_duty_days', count(*) filter (where work_date<=today and (weekend_approved or (not is_working and worked and punched))),
    'approved_weekly_off_duty_days', count(*) filter (where work_date<=today and weekend_approved),
    'late_days', count(*) filter (where is_working and worked and late and not on_leave and work_date<=today),
    'pending_late_days', count(*) filter (where is_working and worked and late and not on_leave and pending_late_review and work_date<=today),
    'absent_days', count(*) filter (where is_working and status='absent' and not on_leave and work_date<=today),
    'leave_days', count(*) filter (where is_working and on_leave and not worked and status is distinct from 'holiday' and work_date<=today),
    'unrecorded_days', count(*) filter (where is_working and status is null and not on_leave and work_date<today)
  )
  from attendance_days;
$$;

create or replace function public.compute_hr_payroll_voucher_attendance(requested_payroll_id uuid, as_of timestamptz)
returns jsonb language sql stable set search_path='' as $$
  select public.compute_hr_payroll_attendance_period(employee_record_id,period_start,period_end,as_of)
  from public.hr_payroll_records where id=requested_payroll_id;
$$;

create function public.current_hr_attendance_deduction_rule(requested_employee_id uuid, salary_start date)
returns jsonb language sql stable set search_path='' as $$
  select to_jsonb(rule)-'updated_at'-'updated_by'-'employee_record_id'
  from public.hr_attendance_deduction_rules rule
  where rule.employee_record_id=requested_employee_id and rule.effective_from<=salary_start
  order by rule.effective_from desc limit 1;
$$;

create function public.calculate_hr_attendance_deductions(requested_employee_id uuid, salary_start date,
  salary_end date, base numeric, currency text, rule jsonb)
returns jsonb language plpgsql stable set search_path='' as $$
declare
  attendance jsonb;
  late_days integer;
  pending_days integer;
  absent_days integer;
  workdays integer;
  late_units integer;
  daily_rate numeric;
  problem text;
  late_mode text := rule->>'late_mode';
  absence_mode text := rule->>'absence_mode';
begin
  if rule is null then return null; end if;
  if salary_start is null or salary_end is null or not isfinite(salary_start) or not isfinite(salary_end)
    or salary_start>salary_end or salary_start<'1900-01-01' or salary_end>'9999-12-31' then
    raise exception 'Choose a valid salary period';
  end if;
  attendance:=public.compute_hr_payroll_attendance_period(requested_employee_id,salary_start,salary_end,now());
  late_days:=(attendance->>'late_days')::integer;
  pending_days:=(attendance->>'pending_late_days')::integer;
  absent_days:=(attendance->>'absent_days')::integer;
  workdays:=(attendance->>'working_days')::integer;
  late_units:=case when late_mode='none' then 0 else (late_days-pending_days)/(rule->>'late_every')::integer end;
  daily_rate:=coalesce(round(base/nullif(workdays,0),2),0);
  if (late_mode<>'none' or absence_mode<>'none') and attendance->>'schedule_complete'<>'true' then
    problem:='Complete the employee work schedule before approving attendance deductions.';
  elsif (late_mode='fixed' or absence_mode='fixed') and rule->>'currency' is distinct from currency then
    problem:='Review the attendance deduction rules for the employee''s current salary currency.';
  end if;
  return jsonb_build_object(
    'rule',rule,'review_reason',problem,'late_days',late_days,'pending_late_days',pending_days,
    'absent_days',absent_days,'scheduled_workdays',workdays,'daily_rate',daily_rate,'late_units',late_units,
    'late_deduction',case when problem is not null then 0 when late_mode='fixed' then late_units*(rule->>'late_amount')::numeric
      when late_mode='daily_rate' then late_units*daily_rate else 0 end,
    'absence_deduction',case when problem is not null then 0 when absence_mode='fixed' then absent_days*(rule->>'absence_amount')::numeric
      when absence_mode='daily_rate' then absent_days*daily_rate else 0 end
  );
end $$;

alter function public.save_hr_payroll_draft_v1(uuid,uuid,date,date,numeric,numeric,numeric,numeric,text,date,boolean,text,uuid,timestamptz)
  rename to store_hr_payroll_draft_v1;

create or replace function public.save_hr_payroll_draft_with_attendance(actor_profile_id uuid, requested_employee_id uuid,
  requested_start date, requested_end date, requested_base numeric, requested_allowance numeric,
  requested_bonus numeric, requested_manual numeric, requested_currency text, requested_effective date,
  date_confirmed boolean, requested_notes text, requested_payroll_id uuid, expected_updated_at timestamptz,
  requested_late_deduction numeric, requested_absence_deduction numeric)
returns uuid language plpgsql volatile security definer set search_path='' as $$
declare saved_id uuid; previous_context text; breakdown jsonb; late_amount numeric; absence_amount numeric;
begin
  perform public.assert_hr_admin(actor_profile_id);
  perform 1 from public.hr_employee_records where id=requested_employee_id for update;
  if requested_manual is null or not (requested_manual>=0 and requested_manual<1e14 and round(requested_manual,2)=requested_manual)
    or (requested_late_deduction is not null and not (requested_late_deduction>=0 and requested_late_deduction<1e14 and round(requested_late_deduction,2)=requested_late_deduction))
    or (requested_absence_deduction is not null and not (requested_absence_deduction>=0 and requested_absence_deduction<1e14 and round(requested_absence_deduction,2)=requested_absence_deduction))
  then raise exception 'Enter valid attendance and other deductions'; end if;

  breakdown:=public.calculate_hr_attendance_deductions(requested_employee_id,requested_start,requested_end,requested_base,
    requested_currency,public.current_hr_attendance_deduction_rule(requested_employee_id,requested_start));
  late_amount:=coalesce((breakdown->>'late_deduction')::numeric,requested_late_deduction);
  absence_amount:=coalesce((breakdown->>'absence_deduction')::numeric,requested_absence_deduction);
  saved_id:=public.store_hr_payroll_draft_v1(actor_profile_id,requested_employee_id,requested_start,requested_end,
    requested_base,requested_allowance,requested_bonus,
    requested_manual+coalesce(late_amount,0)+coalesce(absence_amount,0),
    requested_currency,requested_effective,date_confirmed,requested_notes,requested_payroll_id,expected_updated_at);

  previous_context:=coalesce(current_setting('app.payroll_v1_id',true),'');
  perform set_config('app.payroll_v1_id',saved_id::text,true);
  update public.hr_payroll_records set late_deduction=late_amount, absence_deduction=absence_amount,
    attendance_rule_snapshot=breakdown where id=saved_id;
  perform set_config('app.payroll_v1_id',previous_context,true);
  return saved_id;
end $$;

-- Both the monthly generator and existing callers use the same rule calculation.
create function public.save_hr_payroll_draft_v1(actor_profile_id uuid, requested_employee_id uuid,
  requested_start date, requested_end date, requested_base numeric, requested_allowance numeric,
  requested_bonus numeric, requested_manual numeric, requested_currency text, requested_effective date,
  date_confirmed boolean, requested_notes text, requested_payroll_id uuid default null, expected_updated_at timestamptz default null)
returns uuid language sql volatile security definer set search_path='' as $$
  select public.save_hr_payroll_draft_with_attendance(actor_profile_id,requested_employee_id,requested_start,requested_end,
    requested_base,requested_allowance,requested_bonus,requested_manual,requested_currency,requested_effective,
    date_confirmed,requested_notes,requested_payroll_id,expected_updated_at,null,null);
$$;

create function public.quote_hr_payroll_with_deduction_rules(actor_profile_id uuid, requested_employee_id uuid,
  effective_date date, requested_currency text, base numeric, allowance numeric, bonus numeric, manual numeric,
  manual_late numeric, manual_absence numeric, excluded_payroll_id uuid, period_start date, period_end date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare breakdown jsonb; quote jsonb; attendance_amount numeric;
begin
  perform public.assert_hr_admin(actor_profile_id);
  breakdown:=public.calculate_hr_attendance_deductions(requested_employee_id,period_start,period_end,base,
    requested_currency,public.current_hr_attendance_deduction_rule(requested_employee_id,period_start));
  attendance_amount:=coalesce((breakdown->>'late_deduction')::numeric,manual_late,0)
    +coalesce((breakdown->>'absence_deduction')::numeric,manual_absence,0);
  quote:=public.hr_payroll_quote_with_overtime(actor_profile_id,requested_employee_id,effective_date,requested_currency,
    base,allowance,bonus,manual+attendance_amount,excluded_payroll_id,period_start,period_end);
  return quote||jsonb_build_object('attendance',breakdown,'attendance_deductions',attendance_amount,'manual',manual);
end $$;

create function public.guard_hr_attendance_deduction_rules()
returns trigger language plpgsql security definer set search_path='' as $$
declare current_rule jsonb; expected jsonb;
begin
  current_rule:=case when new.status='approved' then public.current_hr_attendance_deduction_rule(new.employee_record_id,new.period_start)
    else old.attendance_rule_snapshot->'rule' end;
  if new.status='approved' and current_rule is distinct from old.attendance_rule_snapshot->'rule' then
    raise exception 'Attendance deduction rules changed. Save and recalculate this Draft before approving';
  end if;
  expected:=public.calculate_hr_attendance_deductions(new.employee_record_id,new.period_start,new.period_end,new.base_salary,new.currency,current_rule);
  if expected->>'review_reason' is not null then raise exception '%',expected->>'review_reason'; end if;
  if expected is not null and ((expected->>'late_deduction')::numeric is distinct from new.late_deduction
    or (expected->>'absence_deduction')::numeric is distinct from new.absence_deduction) then
    raise exception 'Attendance deductions changed. Review and recalculate payroll before continuing';
  end if;
  return new;
end $$;

create trigger guard_hr_attendance_deduction_rules before update of status on public.hr_payroll_records
  for each row when (old.status is distinct from new.status and new.status in ('approved','paid'))
  execute function public.guard_hr_attendance_deduction_rules();

-- The older excusal guard still protects manually entered deductions.
-- Policy deductions above are already verified by their exact recalculation.
create or replace function public.guard_hr_reviewed_late_deduction()
returns trigger language plpgsql set search_path='' as $$
begin
  if new.attendance_rule_snapshot is null and coalesce(new.late_deduction,0)>0 and exists (
    select 1 from public.hr_attendance_correction_requests review
    where review.employee_record_id=new.employee_record_id and review.request_kind='late_review' and review.status='approved'
      and review.work_date between new.period_start and new.period_end
      and (review.reviewed_at>old.updated_at or
        (public.compute_hr_payroll_voucher_attendance(new.id,now())->>'late_days')::integer=0)
  ) then
    raise exception 'Review the late deduction after the approved attendance excusal before proceeding with payroll';
  end if;
  return new;
end $$;

revoke all on function public.store_hr_payroll_draft_v1(uuid,uuid,date,date,numeric,numeric,numeric,numeric,text,date,boolean,text,uuid,timestamptz)
  from public,anon,authenticated,service_role;
revoke all on function public.compute_hr_payroll_attendance_period(uuid,date,date,timestamptz),
  public.current_hr_attendance_deduction_rule(uuid,date),public.calculate_hr_attendance_deductions(uuid,date,date,numeric,text,jsonb),
  public.guard_hr_attendance_deduction_rules(),
  public.save_hr_payroll_draft_v1(uuid,uuid,date,date,numeric,numeric,numeric,numeric,text,date,boolean,text,uuid,timestamptz),
  public.save_hr_attendance_deduction_rule(uuid,uuid,date,integer,text,numeric,text,numeric),
  public.quote_hr_payroll_with_deduction_rules(uuid,uuid,date,text,numeric,numeric,numeric,numeric,numeric,numeric,uuid,date,date)
  from public,anon,authenticated;
grant execute on function public.compute_hr_payroll_attendance_period(uuid,date,date,timestamptz),
  public.save_hr_payroll_draft_v1(uuid,uuid,date,date,numeric,numeric,numeric,numeric,text,date,boolean,text,uuid,timestamptz),
  public.save_hr_attendance_deduction_rule(uuid,uuid,date,integer,text,numeric,text,numeric),
  public.quote_hr_payroll_with_deduction_rules(uuid,uuid,date,text,numeric,numeric,numeric,numeric,numeric,numeric,uuid,date,date)
  to service_role;

do $$
declare
  definition text := pg_get_functiondef('public.generate_hr_monthly_payroll_at_v1(uuid,date,timestamptz)'::regprocedure);
  old_message constant text := 'Scheduled loan deductions exceed base salary. Review this payroll.';
begin
  if strpos(definition,old_message)>0 then
    execute replace(definition,old_message,'Calculated deductions exceed gross salary. Review this payroll.');
  end if;
end $$;

notify pgrst,'reload schema';
commit;
