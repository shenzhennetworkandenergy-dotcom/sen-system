-- Reuse the signed approval flow for explicit assignment as an active employee.
create or replace function public.approve_hr_recruitment_job_application(
  actor_id uuid, application_id uuid, requested_probation_end date, requested_employment_type text,
  requested_document_id uuid, requested_file_name text, requested_file_bytes bigint,
  requested_employee_status text
) returns uuid language plpgsql security definer set search_path=public as $$
declare
  application public.hr_recruitment_job_applications%rowtype;
  employee public.hr_employee_records%rowtype;
  candidate public.profiles%rowtype;
  employee_id uuid;
  start_day date := (now() at time zone 'Asia/Dhaka')::date;
begin
  perform public.assert_actor_permission(actor_id,'hr.manage_recruitment');
  perform public.assert_actor_permission(actor_id,'hr.manage_employees');
  if requested_employee_status is null or requested_employee_status not in ('active','probation') then
    raise exception 'Choose a valid employee status.';
  end if;

  select * into application from public.hr_recruitment_job_applications where id=application_id for update;
  if application.status='APPROVED' then
    if requested_employee_status='active' and not exists (
      select 1 from public.hr_employee_records
      where id=application.employee_record_id and employment_status='active' and archived_at is null
    ) then
      raise exception 'This application is already approved. Review the linked employee record.';
    end if;
    return application.employee_record_id;
  end if;
  if application.status is distinct from 'VERIFIED' or application.applicant_signed_at is null then
    raise exception 'Verify the applicant-signed application before approval.';
  end if;

  select * into candidate from public.profiles where id=application.profile_id for update;
  if candidate.status is distinct from 'active' or candidate.archived_at is not null
      or candidate.role not in ('employee','admin') then
    raise exception 'An active staff account is required for onboarding.';
  end if;

  select * into employee from public.hr_employee_records where profile_id=candidate.id for update;
  if employee.archived_at is not null or employee.employment_status='terminated' then
    raise exception 'Resolve the existing archived or terminated HR record before approval.';
  end if;
  if requested_employee_status='active' and employee.employment_status='on_leave' then
    raise exception 'Resolve the existing on-leave status before assigning this employee as active.';
  end if;

  employee_id := employee.id;
  if employee_id is null then
    if requested_probation_end < start_day
        or (requested_employee_status='probation' and requested_probation_end is null) then
      raise exception 'Choose a probation end date on or after the start date.';
    end if;

    employee_id := public.create_hr_employee(
      actor_id,candidate.id,null,application.position_applied_for,requested_employment_type,
      start_day,null,null,null,application.salary_currency
    );
    update public.hr_employee_records
    set employment_status=requested_employee_status,
        probation_end_date=requested_probation_end,
        emergency_contact_name=application.emergency_contact_name,
        emergency_contact_phone=application.emergency_contact_phone
    where id=employee_id;

    insert into public.hr_employee_profiles
      (employee_record_id,preferred_name,father_name,mother_name,date_of_birth,gender,nationality,national_id,passport_number,
       personal_email,personal_phone,present_address,permanent_address,marital_status,updated_by)
    values (
      employee_id,application.full_name,application.father_name,application.mother_name,application.date_of_birth,
      case lower(application.gender) when 'boy' then 'male' when 'male' then 'male'
        when 'girl' then 'female' when 'female' then 'female'
        when 'prefer not to say' then 'prefer_not_to_say' end,
      application.nationality,application.nid_number,application.passport_number,application.email,application.phone,
      application.present_address,application.permanent_address,application.marital_status,actor_id
    );
  elsif requested_employee_status='active' and employee.employment_status='probation' then
    update public.hr_employee_records
    set employment_status='active',updated_by=actor_id,updated_at=now()
    where id=employee_id;
  end if;

  perform public.attach_hr_recruitment_signed_document(application,'hr_signed',requested_document_id,requested_file_name,requested_file_bytes);
  update public.hr_recruitment_job_applications set status='APPROVED',employee_record_id=employee_id,
    approved_at=now(),approved_by=actor_id,updated_at=now() where id=application.id;
  insert into public.audit_logs(actor_id,actor_role,target_profile_id,action,module,entity_type,entity_id,description,new_values)
  select actor_id,p.role,candidate.id,'hr.recruitment_approved','hr','recruitment_application',application.id::text,
    'Recruitment approved with the HR-signed and sealed application.',
    jsonb_build_object('employee_record_id',e.id,'employment_status',e.employment_status)
  from public.profiles p cross join public.hr_employee_records e where p.id=actor_id and e.id=employee_id;
  return employee_id;
end $$;

-- Keep the existing probation caller available during rollout and for other callers.
create or replace function public.approve_hr_recruitment_job_application(
  actor_id uuid, application_id uuid, requested_probation_end date, requested_employment_type text,
  requested_document_id uuid, requested_file_name text, requested_file_bytes bigint
) returns uuid language sql security definer set search_path='' as $$
  select public.approve_hr_recruitment_job_application(
    actor_id, application_id, requested_probation_end, requested_employment_type,
    requested_document_id, requested_file_name, requested_file_bytes, 'probation'
  );
$$;

revoke all on function public.approve_hr_recruitment_job_application(uuid,uuid,date,text,uuid,text,bigint,text) from public,anon,authenticated;
grant execute on function public.approve_hr_recruitment_job_application(uuid,uuid,date,text,uuid,text,bigint,text) to service_role;

notify pgrst,'reload schema';
