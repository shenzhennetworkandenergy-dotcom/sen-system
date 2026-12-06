begin;

create unique index hr_late_review_one_active_per_attendance
  on public.hr_attendance_correction_requests(attendance_id)
  where request_kind='late_review' and status in ('pending','approved');

create function public.capture_hr_attendance_weekly_off()
returns trigger language plpgsql set search_path='' as $$
begin
  if new.check_in is not null and new.scheduled_weekly_off is null then
    select not schedule.is_working into new.scheduled_weekly_off
    from public.hr_employee_work_schedules schedule where schedule.employee_record_id=new.employee_record_id
      and schedule.weekday=extract(dow from new.work_date);
  end if;
  return new;
end $$;

create trigger capture_hr_attendance_weekly_off before insert or update of check_in on public.hr_attendance
  for each row execute function public.capture_hr_attendance_weekly_off();

-- Preserve employee/location checks, server timestamps and overnight checkout.
do $$
declare
  definition text := replace(pg_get_functiondef('public.hr_record_self_attendance(uuid,text,text)'::regprocedure),chr(13),'');
  old_guard constant text := $guard$if requested_event = 'check_in' and schedule_is_working is false then
    raise exception 'Today is configured as a non-working day';
  end if;$guard$;
  new_guard constant text := $guard$if requested_event = 'check_in' and schedule_is_working is false then
    v_scheduled_start_at := null;
    v_scheduled_end_at := null;
  end if;$guard$;
begin
  if strpos(definition,old_guard)=0 then
    raise exception 'Review the installed self-attendance weekly off-day guard';
  end if;
  execute replace(definition,old_guard,new_guard);
end $$;

create function public.hr_pending_weekend_duty()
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
  order by attendance.work_date desc,employee.employee_number
  limit 100;
$$;

create or replace function public.approve_hr_weekend_overtime(actor_profile_id uuid, requested_employee_id uuid, requested_work_date date)
returns void language plpgsql security definer set search_path='' as $$
declare
  employee public.hr_employee_records%rowtype;
  attendance public.hr_attendance%rowtype;
begin
  perform public.assert_hr_admin(actor_profile_id);
  select * into employee from public.hr_employee_records where id=requested_employee_id for update;
  select * into attendance from public.hr_attendance
    where employee_record_id=requested_employee_id and work_date=requested_work_date for update;
  if employee.id is null or requested_work_date<employee.hire_date
    or (employee.termination_date is not null and requested_work_date>employee.termination_date)
    or attendance.check_in is null or attendance.work_date>timezone(attendance.timezone,now())::date
    or attendance.status not in ('present','late','half_day','remote','overtime','holiday_overtime')
    or not coalesce(attendance.scheduled_weekly_off, exists (
      select 1 from public.hr_employee_work_schedules schedule
      where schedule.employee_record_id=employee.id and schedule.weekday=extract(dow from attendance.work_date)
        and not schedule.is_working
    )) then raise exception 'Select a weekly off day with an attendance punch'; end if;
  if exists (select 1 from public.hr_weekend_overtime
      where employee_record_id=employee.id and work_date=attendance.work_date) then return; end if;
  if exists (
    select 1 from public.hr_payroll_records payroll where payroll.employee_record_id=employee.id
      and attendance.work_date between payroll.period_start and payroll.period_end and payroll.status in ('approved','paid')
  ) then raise exception 'Payroll is already approved or paid for this date. Review the payroll before adding overtime'; end if;
  insert into public.hr_weekend_overtime (employee_record_id, work_date, check_in, approved_by)
  values (employee.id, attendance.work_date, attendance.check_in, actor_profile_id);
  insert into public.audit_logs(actor_id, actor_role, action, module, entity_type, entity_id, description, new_values)
  values (actor_profile_id, 'admin', 'hr.weekend_overtime_approved', 'hr', 'hr_employee_record', employee.id::text,
    'Weekly off-day punch approved for payroll overtime.', jsonb_build_object('work_date',attendance.work_date,'check_in',attendance.check_in));
end $$;

create function public.hr_request_late_review(actor_profile_id uuid, requested_work_date date, requested_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare punch public.hr_attendance%rowtype;
begin
  if requested_reason is null or char_length(trim(requested_reason)) not between 3 and 1000 then
    raise exception 'Enter a reason between 3 and 1000 characters';
  end if;
  select attendance.* into punch
  from public.hr_attendance attendance
  join public.hr_employee_records employee on employee.id=attendance.employee_record_id and employee.archived_at is null
  join public.profiles profile on profile.id=employee.profile_id
    and profile.role='employee' and profile.status='active' and profile.archived_at is null
  left join public.hr_employee_work_schedules schedule on schedule.employee_record_id=employee.id
    and schedule.weekday=extract(dow from attendance.work_date)
  where employee.profile_id=actor_profile_id and attendance.work_date=requested_work_date
    and attendance.work_date<=timezone(attendance.timezone,now())::date
    and not coalesce(attendance.scheduled_weekly_off,not schedule.is_working,false)
    and (attendance.status='late' or (attendance.status in ('present','half_day','remote')
      and attendance.check_in_variance_minutes>coalesce((select late_grace_minutes from public.hr_settings where id),0)))
  for update of attendance;
  if punch.id is null then raise exception 'Choose a recorded late day from your attendance'; end if;
  if exists(select 1 from public.hr_attendance_correction_requests correction
    where correction.employee_record_id=punch.employee_record_id and correction.work_date=punch.work_date
      and (correction.status='pending' or correction.request_kind='late_review' and correction.status='approved'))
    then raise exception 'A review for this day is already pending or approved'; end if;
  insert into public.hr_attendance_correction_requests(employee_record_id,attendance_id,work_date,requested_status,reason,request_kind)
  values(punch.employee_record_id,punch.id,punch.work_date,'present',trim(requested_reason),'late_review');
end $$;

create or replace function public.hr_review_attendance_correction(actor_profile_id uuid,requested_correction_id uuid,requested_decision text,requested_note text)
returns void language plpgsql security definer set search_path=public
as $$
declare correction public.hr_attendance_correction_requests%rowtype; target_profile uuid; request_label text;
begin
  perform public.assert_hr_admin(actor_profile_id);
  if requested_decision not in('approved','rejected') then raise exception 'Invalid correction decision'; end if;
  select * into correction from public.hr_attendance_correction_requests where id=requested_correction_id for update;
  if correction.id is null or correction.status<>'pending' then raise exception 'Only pending corrections can be reviewed'; end if;
  request_label:=case when correction.request_kind='late_review' then 'Late attendance review' else 'Attendance correction' end;
  -- An excusal preserves the original check-in and checkout timestamps.
  if requested_decision='approved' and correction.request_kind='correction' then
    perform public.hr_record_attendance(actor_profile_id,correction.employee_record_id,correction.work_date,
      correction.requested_status,correction.requested_check_in,correction.requested_check_out,
      'Approved attendance correction','correction');
  end if;
  update public.hr_attendance_correction_requests set status=requested_decision,reviewed_by=actor_profile_id,
    reviewed_at=now(),review_note=nullif(trim(requested_note),''),updated_at=now() where id=correction.id;
  select profile_id into target_profile from public.hr_employee_records where id=correction.employee_record_id;
  insert into public.customer_notifications(profile_id,notification_type,title,message,entity_type,entity_id)
  values(target_profile,'system',request_label||' '||requested_decision,
    'Your '||lower(request_label)||' was '||requested_decision||'.','hr_attendance_correction',correction.id);
end $$;

revoke all on function public.capture_hr_attendance_weekly_off(),public.hr_request_late_review(uuid,date,text),
  public.hr_pending_weekend_duty() from public,anon,authenticated;
grant execute on function public.hr_request_late_review(uuid,date,text),public.hr_pending_weekend_duty() to service_role;

create function public.guard_hr_reviewed_late_deduction()
returns trigger language plpgsql set search_path='' as $$
begin
  if coalesce(new.late_deduction,0)>0 and exists (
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

create trigger guard_hr_reviewed_late_deduction before update of status on public.hr_payroll_records
  for each row when (old.status is distinct from new.status and new.status in ('approved','paid'))
  execute function public.guard_hr_reviewed_late_deduction();

revoke all on function public.guard_hr_reviewed_late_deduction() from public,anon,authenticated;

notify pgrst, 'reload schema';
commit;
