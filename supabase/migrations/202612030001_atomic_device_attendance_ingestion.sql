create or replace function public.hr_ingest_device_attendance_event(
  requested_device_id uuid,
  requested_event_uid text,
  requested_employee_id uuid,
  requested_event_type text,
  requested_occurred_at timestamptz,
  requested_metadata jsonb,
  requested_timezone text,
  requested_start_time time,
  requested_end_time time,
  requested_late_grace integer
) returns table (
  duplicate boolean,
  applied_work_date date,
  applied_timezone text
)
language plpgsql
set search_path = public
as $$
declare
  stored_event public.hr_attendance_events%rowtype;
  result_date date;
  result_timezone text;
begin
  insert into public.hr_attendance_events (
    device_id, event_uid, employee_record_id, event_type, occurred_at, raw_metadata
  ) values (
    requested_device_id, requested_event_uid, requested_employee_id,
    requested_event_type, requested_occurred_at, coalesce(requested_metadata, '{}'::jsonb)
  )
  on conflict (device_id, event_uid) do nothing
  returning * into stored_event;

  if stored_event.id is null then
    select * into strict stored_event
    from public.hr_attendance_events
    where device_id = requested_device_id and event_uid = requested_event_uid
    for update;

    if stored_event.processed_at is not null then
      return query select true, null::date, null::text;
      return;
    end if;
    if stored_event.employee_record_id is distinct from requested_employee_id
        or stored_event.event_type is distinct from requested_event_type
        or stored_event.occurred_at is distinct from requested_occurred_at then
      raise exception 'Attendance retry differs from its stored event';
    end if;

    -- The previous API could apply a punch but fail to mark it processed.
    select attendance.work_date, attendance.timezone
    into result_date, result_timezone
    from public.hr_attendance attendance
    where attendance.employee_record_id = stored_event.employee_record_id
      and case stored_event.event_type
        when 'check_in' then attendance.check_in = stored_event.occurred_at
        else attendance.check_out = stored_event.occurred_at
      end
    order by attendance.work_date desc
    limit 1;
  end if;

  if result_date is null then
    select applied.applied_work_date, applied.applied_timezone
    into strict result_date, result_timezone
    from public.hr_apply_device_attendance_event(
      stored_event.employee_record_id, stored_event.event_type, stored_event.occurred_at,
      requested_timezone, requested_start_time, requested_end_time, requested_late_grace
    ) applied;
  end if;

  update public.hr_attendance_events
  set processed_at = clock_timestamp(), processing_error = null
  where id = stored_event.id;

  update public.hr_attendance_devices
  set last_seen_at = clock_timestamp()
  where id = stored_event.device_id;

  return query select false, result_date, result_timezone;
end;
$$;

revoke all on function public.hr_ingest_device_attendance_event(
  uuid, text, uuid, text, timestamptz, jsonb, text, time, time, integer
) from public, anon, authenticated;
grant execute on function public.hr_ingest_device_attendance_event(
  uuid, text, uuid, text, timestamptz, jsonb, text, time, time, integer
) to service_role;
