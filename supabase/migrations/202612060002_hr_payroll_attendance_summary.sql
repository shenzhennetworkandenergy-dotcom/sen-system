begin;

alter table public.hr_attendance add column scheduled_weekly_off boolean;
alter table public.hr_attendance_correction_requests add column request_kind text not null default 'correction'
  check(request_kind in ('correction','late_review'));

alter table public.hr_payroll_records
  add column late_deduction numeric(18,2) check (late_deduction>=0),
  add column absence_deduction numeric(18,2) check (absence_deduction>=0),
  add column voucher_attendance_snapshot jsonb
    check (voucher_attendance_snapshot is null or jsonb_typeof(voucher_attendance_snapshot)='object');

create function public.save_hr_payroll_draft_with_attendance(actor_profile_id uuid, requested_employee_id uuid,
  requested_start date, requested_end date, requested_base numeric, requested_allowance numeric,
  requested_bonus numeric, requested_manual numeric, requested_currency text, requested_effective date,
  date_confirmed boolean, requested_notes text, requested_payroll_id uuid, expected_updated_at timestamptz,
  requested_late_deduction numeric, requested_absence_deduction numeric)
returns uuid language plpgsql volatile security definer set search_path='' as $$
declare saved_id uuid; previous_context text;
begin
  if requested_manual is null or not (requested_manual>=0 and requested_manual<1e14 and round(requested_manual,2)=requested_manual)
    or (requested_late_deduction is not null and not (requested_late_deduction>=0 and requested_late_deduction<1e14 and round(requested_late_deduction,2)=requested_late_deduction))
    or (requested_absence_deduction is not null and not (requested_absence_deduction>=0 and requested_absence_deduction<1e14 and round(requested_absence_deduction,2)=requested_absence_deduction))
  then raise exception 'Enter valid attendance and other deductions'; end if;

  saved_id:=public.save_hr_payroll_draft_v1(actor_profile_id,requested_employee_id,requested_start,requested_end,
    requested_base,requested_allowance,requested_bonus,
    requested_manual+coalesce(requested_late_deduction,0)+coalesce(requested_absence_deduction,0),
    requested_currency,requested_effective,date_confirmed,requested_notes,requested_payroll_id,expected_updated_at);

  previous_context:=coalesce(current_setting('app.payroll_v1_id',true),'');
  perform set_config('app.payroll_v1_id',saved_id::text,true);
  update public.hr_payroll_records
    set late_deduction=requested_late_deduction, absence_deduction=requested_absence_deduction
    where id=saved_id;
  perform set_config('app.payroll_v1_id',previous_context,true);
  return saved_id;
end $$;

create function public.compute_hr_payroll_voucher_attendance(requested_payroll_id uuid, as_of timestamptz)
returns jsonb language sql stable set search_path='' as $$
  with attendance_days as (
    select day.work_date::date as work_date, coalesce(not attendance.scheduled_weekly_off,schedule.is_working) as is_working, attendance.status,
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
      on approved_overtime.employee_record_id=employee.id and approved_overtime.work_date=day.work_date::date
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

create function public.snapshot_hr_payroll_voucher_attendance()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  new.voucher_attendance_snapshot:=public.compute_hr_payroll_voucher_attendance(new.id,new.paid_at);
  return new;
end $$;

create trigger snapshot_hr_payroll_voucher_attendance before update of status on public.hr_payroll_records
  for each row when (old.status='approved' and new.status='paid')
  execute function public.snapshot_hr_payroll_voucher_attendance();

create function public.hr_payroll_voucher_attendance(requested_payroll_id uuid)
returns jsonb language sql stable set search_path='' as $$
  select coalesce(voucher_attendance_snapshot,public.compute_hr_payroll_voucher_attendance(id,now()))
    || jsonb_build_object('captured_at_payment',voucher_attendance_snapshot is not null)
  from public.hr_payroll_records where id=requested_payroll_id;
$$;

revoke all on function public.save_hr_payroll_draft_with_attendance(uuid,uuid,date,date,numeric,numeric,numeric,numeric,text,date,boolean,text,uuid,timestamptz,numeric,numeric),
  public.compute_hr_payroll_voucher_attendance(uuid,timestamptz),public.snapshot_hr_payroll_voucher_attendance(),
  public.hr_payroll_voucher_attendance(uuid) from public,anon,authenticated;
grant execute on function public.save_hr_payroll_draft_with_attendance(uuid,uuid,date,date,numeric,numeric,numeric,numeric,text,date,boolean,text,uuid,timestamptz,numeric,numeric),
  public.compute_hr_payroll_voucher_attendance(uuid,timestamptz),public.hr_payroll_voucher_attendance(uuid) to service_role;

notify pgrst, 'reload schema';
commit;
