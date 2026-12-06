begin;

alter table public.hr_weekend_overtime
  alter column check_in drop not null,
  add column duty_kind text not null default 'weekly_off'
    check(duty_kind in ('weekly_off','workday_extra')),
  add column recorded_source text not null default 'punch'
    check(recorded_source in ('punch','admin')),
  add constraint hr_duty_punch_evidence
    check(recorded_source='admin' or (duty_kind='weekly_off' and check_in is not null));

create function public.record_hr_manual_duty(actor_profile_id uuid, requested_employee_id uuid,
  requested_work_date date, requested_duty_kind text, requested_note text)
returns void language plpgsql security definer set search_path='' as $$
declare
  employee public.hr_employee_records%rowtype;
  attendance public.hr_attendance%rowtype;
  schedule public.hr_employee_work_schedules%rowtype;
  duty_timezone text;
  weekly_off boolean;
  existing_kind text;
begin
  perform public.assert_hr_admin(actor_profile_id);
  if requested_work_date is null or not isfinite(requested_work_date)
    or requested_duty_kind is null or requested_duty_kind not in ('weekly_off','workday_extra')
    or char_length(coalesce(trim(requested_note),''))>1000 then
    raise exception 'Choose an employee, a valid duty date and a duty type';
  end if;

  -- The same employee lock serializes punch approvals, manual duty and payroll.
  select * into employee from public.hr_employee_records where id=requested_employee_id and archived_at is null for update;
  if employee.id is null or employee.hire_date is null or requested_work_date<employee.hire_date
    or (employee.termination_date is not null and requested_work_date>employee.termination_date) then
    raise exception 'Choose a date within the employee''s recorded employment';
  end if;

  select * into schedule from public.hr_employee_work_schedules
    where employee_record_id=employee.id and weekday=extract(dow from requested_work_date);
  select location.timezone into duty_timezone from public.work_locations location where location.id=employee.work_location_id;
  if requested_work_date>timezone(coalesce(schedule.timezone,duty_timezone,'Asia/Dhaka'),now())::date then
    raise exception 'Duty can only be recorded for today or a past date';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(employee.id::text||':'||requested_work_date::text,0));
  select * into attendance from public.hr_attendance
    where employee_record_id=employee.id and work_date=requested_work_date for update;
  weekly_off:=coalesce(attendance.scheduled_weekly_off,not schedule.is_working);

  select duty_kind into existing_kind from public.hr_weekend_overtime
    where employee_record_id=employee.id and work_date=requested_work_date;
  if existing_kind=requested_duty_kind then return; end if;
  if existing_kind is not null then raise exception 'Duty has already been recorded for this employee and date'; end if;

  if requested_duty_kind='weekly_off' then
    if weekly_off is distinct from true then raise exception 'Choose a scheduled weekly off day for this employee'; end if;
    if attendance.check_in is not null then
      raise exception 'This day has a punch. Review it in Weekend duty awaiting approval';
    end if;
    if exists(select 1 from public.hr_payroll_records payroll
      where payroll.employee_record_id=employee.id and payroll.status in ('approved','paid')
        and requested_work_date between payroll.period_start and payroll.period_end) then
      raise exception 'Payroll is already approved or paid for this date. Review the payroll before adding weekend duty';
    end if;
  elsif weekly_off is distinct from false then
    raise exception 'Choose a scheduled workday for extra duty';
  end if;

  insert into public.hr_weekend_overtime(employee_record_id,work_date,approved_by,duty_kind,recorded_source)
    values(employee.id,requested_work_date,actor_profile_id,requested_duty_kind,'admin');
  insert into public.audit_logs(actor_id,actor_role,action,module,entity_type,entity_id,description,new_values)
    values(actor_profile_id,'admin','hr.manual_duty_recorded','hr','hr_employee_record',employee.id::text,
      'Duty verified and recorded by an administrator.',
      jsonb_build_object('work_date',requested_work_date,'duty_kind',requested_duty_kind,'note',nullif(trim(requested_note),'')));
end $$;

revoke all on function public.record_hr_manual_duty(uuid,uuid,date,text,text) from public,anon,authenticated;
grant execute on function public.record_hr_manual_duty(uuid,uuid,date,text,text) to service_role;

create or replace function public.hr_weekend_overtime_for_period(requested_employee_id uuid, period_start date, period_end date)
returns table(amount numeric, work_dates text) language sql stable set search_path='' as $$
  select coalesce(sum(case when employee.salary_currency='BDT' then 800::numeric
      else round(employee.base_salary /
        extract(day from (date_trunc('month', duty.work_date) + interval '1 month -1 day')),2) end),0),
    string_agg(to_char(duty.work_date,'YYYY-MM-DD'), ', ' order by duty.work_date)
  from public.hr_weekend_overtime duty
  join public.hr_employee_records employee on employee.id=duty.employee_record_id
  where duty.employee_record_id=requested_employee_id and duty.work_date between period_start and period_end
    and duty.duty_kind='weekly_off' and (employee.salary_currency='BDT' or employee.base_salary>0);
$$;

create or replace function public.compute_hr_payroll_voucher_attendance(requested_payroll_id uuid, as_of timestamptz)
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
        where review.attendance_id=attendance.id and review.request_kind='late_review' and review.status='approved'
      ) as late,
      approved_overtime.work_date is not null as weekend_approved,
      coalesce(attendance.status='leave',false) or exists (
        select 1 from public.hr_leave_requests leave_request
        where leave_request.employee_record_id=employee.id and leave_request.status='approved'
          and day.work_date::date between leave_request.start_date and leave_request.end_date
      ) as on_leave
    from public.hr_payroll_records payroll
    join public.hr_employee_records employee on employee.id=payroll.employee_record_id
    cross join lateral generate_series(
      greatest(payroll.period_start,coalesce(employee.hire_date,payroll.period_start))::timestamp,
      least(payroll.period_end,coalesce(employee.termination_date,payroll.period_end))::timestamp,
      interval '1 day'
    ) day(work_date)
    left join public.hr_employee_work_schedules schedule
      on schedule.employee_record_id=employee.id and schedule.weekday=extract(dow from day.work_date)
    left join public.hr_attendance attendance
      on attendance.employee_record_id=employee.id and attendance.work_date=day.work_date::date
    left join public.hr_weekend_overtime approved_overtime
      on approved_overtime.employee_record_id=employee.id and approved_overtime.work_date=day.work_date::date and approved_overtime.duty_kind='weekly_off'
    where payroll.id=requested_payroll_id
  )
  select jsonb_build_object(
    'schedule_complete', count(*)>0 and count(*) filter (where is_working is null)=0,
    'working_days', count(*) filter (where is_working and status is distinct from 'holiday'),
    'regular_duty_days', count(*) filter (where is_working and worked and work_date<=today),
    'weekly_off_days', count(*) filter (where not is_working),
    'weekly_off_duty_days', count(*) filter (where work_date<=today and (weekend_approved or (not is_working and worked and punched))),
    'approved_weekly_off_duty_days', count(*) filter (where work_date<=today and weekend_approved),
    'late_days', count(*) filter (where is_working and worked and late and work_date<=today),
    'absent_days', count(*) filter (where is_working and status='absent' and not on_leave and work_date<=today),
    'leave_days', count(*) filter (where is_working and on_leave and not worked and status is distinct from 'holiday' and work_date<=today),
    'unrecorded_days', count(*) filter (where is_working and status is null and not on_leave and work_date<today)
  )
  from attendance_days;
$$;

notify pgrst, 'reload schema';
commit;
