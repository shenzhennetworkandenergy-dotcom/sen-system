-- Recruitment signatures and onboarding. Existing submissions can collect their missing signature.
alter table public.hr_recruitment_job_applications
  drop constraint hr_recruitment_job_applications_status_check,
  add constraint hr_recruitment_job_applications_status_check check (status in ('DRAFT','SUBMITTED','VERIFIED','APPROVED')),
  add column signing_revision bigint not null default 1,
  add column prepared_revision bigint,
  add column applicant_signed_at timestamptz,
  add column verified_at timestamptz,
  add column verified_by uuid references public.profiles(id) on delete set null,
  add column approved_at timestamptz,
  add column approved_by uuid references public.profiles(id) on delete set null,
  add column employee_record_id uuid references public.hr_employee_records(id) on delete set null;

alter table public.hr_recruitment_job_documents
  drop constraint hr_recruitment_job_documents_document_type_check,
  add constraint hr_recruitment_job_documents_document_type_check check (document_type in (
    'photograph','cv','nid_copy','passport_copy','education_certificate','experience_certificate',
    'qualification_certificate','other','applicant_signed','hr_signed'));

-- Any application or attachment edit makes the prior PDF revision stale.
create function public.bump_hr_recruitment_core_revision() returns trigger
language plpgsql set search_path=public as $$
begin
  if old.status='DRAFT' and new.status='DRAFT'
      and (to_jsonb(old) - array['updated_at','signing_revision','prepared_revision'])
          is distinct from (to_jsonb(new) - array['updated_at','signing_revision','prepared_revision']) then
    new.signing_revision := old.signing_revision + 1;
  end if;
  return new;
end $$;

create trigger hr_recruitment_core_revision before update on public.hr_recruitment_job_applications
for each row execute function public.bump_hr_recruitment_core_revision();

create function public.lock_hr_recruitment_child_revision() returns trigger
language plpgsql set search_path=public as $$
declare parent_id uuid; parent_status text; document_kind text;
begin
  if tg_op='DELETE' then parent_id := old.application_id; else parent_id := new.application_id; end if;
  if tg_table_name='hr_recruitment_job_documents' then
    if tg_op='DELETE' then document_kind := old.document_type; else document_kind := new.document_type; end if;
    if document_kind in ('applicant_signed','hr_signed') then
      if tg_op='DELETE' then return old; end if;
      return new;
    end if;
  end if;
  select status into parent_status from public.hr_recruitment_job_applications where id=parent_id for update;
  if parent_status is not null and parent_status <> 'DRAFT' then
    raise exception 'A submitted application is locked.';
  end if;
  update public.hr_recruitment_job_applications set signing_revision=signing_revision+1 where id=parent_id;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;

do $$
declare child text;
begin
  foreach child in array array['education','experience','qualifications','skills','documents'] loop
    execute format(
      'create trigger hr_recruitment_child_revision before insert or update or delete on public.%I for each row execute function public.lock_hr_recruitment_child_revision()',
      'hr_recruitment_job_' || child
    );
  end loop;
end $$;

create function public.attach_hr_recruitment_signed_document(
  application public.hr_recruitment_job_applications, document_kind text, document_id uuid,
  file_name text, file_bytes bigint
) returns void language plpgsql set search_path=public as $$
declare object_path text;
begin
  if document_kind not in ('applicant_signed','hr_signed') then
    raise exception 'Invalid recruitment document stage.';
  end if;
  object_path := format('%s/%s/%s/%s.pdf', application.profile_id, application.id, document_kind, document_id);
  if not exists (select 1 from storage.objects where bucket_id='hr-recruitment-documents' and name=object_path) then
    raise exception 'The signed PDF upload was not found.';
  end if;
  insert into public.hr_recruitment_job_documents
    (id,application_id,profile_id,document_type,title,storage_path,original_name,mime_type,size_bytes)
  values
    (document_id,application.id,application.profile_id,document_kind,
    case document_kind when 'applicant_signed' then 'Applicant-signed application' else 'HR-signed and sealed application' end,
    object_path,left(file_name,255),'application/pdf',file_bytes);
end $$;

revoke all on function public.submit_hr_recruitment_job_application(uuid,uuid,boolean) from public,anon,authenticated;
revoke all on function public.attach_hr_recruitment_signed_document(public.hr_recruitment_job_applications,text,uuid,text,bigint)
  from public,anon,authenticated;

create function public.finalize_hr_recruitment_job_application(
  requested_application_id uuid, requested_profile_id uuid, requested_confirmed boolean,
  requested_revision bigint, requested_document_id uuid, requested_file_name text, requested_file_bytes bigint
) returns text language plpgsql security definer set search_path=public as $$
declare app public.hr_recruitment_job_applications%rowtype; sequence_value integer; v_application_year integer:=extract(year from current_date)::integer; generated text;
begin
  perform public.assert_actor_permission(requested_profile_id, 'hr.access_recruitment');
  select a.* into app from public.hr_recruitment_job_applications a where a.id=requested_application_id and a.profile_id=requested_profile_id for update;
  if app.id is null or app.status not in ('DRAFT','SUBMITTED') then
    raise exception 'This application cannot be submitted.';
  end if;
  if app.applicant_signed_at is not null then return app.application_number; end if;
  if requested_revision is distinct from app.signing_revision or app.prepared_revision is distinct from app.signing_revision then
    raise exception 'Download the current application PDF before uploading the signed copy.';
  end if;
  if not exists(select 1 from public.hr_recruitment_processes p where p.id=app.process_id and p.profile_id=requested_profile_id and p.terms_version='SEN-RECRUITMENT-LITE-V2' and p.status='terms_completed' and p.current_step=9) then raise exception 'Recruitment Terms V2 must be completed.'; end if;
  if requested_confirmed is not true then raise exception 'Final confirmation is required.'; end if;
  if nullif(trim(app.full_name),'') is null or nullif(trim(app.father_name),'') is null or nullif(trim(app.mother_name),'') is null or app.date_of_birth is null or app.date_of_birth>current_date or nullif(trim(app.gender),'') is null or nullif(trim(app.marital_status),'') is null or nullif(trim(app.nationality),'') is null or nullif(trim(app.phone),'') is null or nullif(trim(app.email),'') is null or nullif(trim(app.present_address),'') is null or nullif(trim(app.permanent_address),'') is null or nullif(trim(app.emergency_contact_name),'') is null or nullif(trim(app.emergency_contact_phone),'') is null or nullif(trim(app.emergency_contact_relationship),'') is null or nullif(trim(app.nid_number),'') is null or nullif(trim(app.position_applied_for),'') is null or app.preferred_joining_date is null or nullif(trim(app.employment_status),'') is null or length(trim(coalesce(app.introduction,''))) not between 100 and 2000 or app.has_experience is null or app.has_qualification is null then raise exception 'Required application information is incomplete.'; end if;
  if app.marital_status='Married' and (nullif(trim(app.spouse_name),'') is null or nullif(trim(app.spouse_contact_number),'') is null) then raise exception 'Spouse details are required.'; end if;
  if nullif(trim(app.passport_number),'') is not null and app.passport_expiry_date is null then raise exception 'Passport expiry date is required.'; end if;
  if app.employment_status='Employed' and (nullif(trim(app.current_employer),'') is null or nullif(trim(app.current_designation),'') is null) then raise exception 'Current employment details are required.'; end if;
  if not exists(select 1 from public.hr_recruitment_job_education e where e.application_id=app.id) then raise exception 'Education is required.'; end if;
  if exists(select 1 from public.hr_recruitment_job_education e where e.application_id=app.id and (nullif(trim(e.degree),'') is null or nullif(trim(e.institution),'') is null or nullif(trim(e.subject),'') is null or e.completion_year is null or not exists(select 1 from public.hr_recruitment_job_documents d where d.application_id=app.id and d.document_type='education_certificate' and d.related_record_id=e.id))) then raise exception 'Education records are incomplete.'; end if;
  if app.has_experience and not exists(select 1 from public.hr_recruitment_job_experience e where e.application_id=app.id) then raise exception 'Work experience is required.'; end if;
  if exists(select 1 from public.hr_recruitment_job_experience e where e.application_id=app.id and (nullif(trim(e.company),'') is null or nullif(trim(e.designation),'') is null or e.from_date is null or (not e.currently_working and e.to_date is null) or nullif(trim(e.responsibilities),'') is null)) then raise exception 'Work experience records are incomplete.'; end if;
  if app.has_qualification and not exists(select 1 from public.hr_recruitment_job_qualifications q where q.application_id=app.id) then raise exception 'Professional qualification is required.'; end if;
  if exists(select 1 from public.hr_recruitment_job_qualifications q where q.application_id=app.id and (nullif(trim(q.qualification_name),'') is null or nullif(trim(q.institution),'') is null or q.completion_year is null)) then raise exception 'Qualification records are incomplete.'; end if;
  if exists(select 1 from public.hr_recruitment_job_skills s where s.application_id=app.id and nullif(trim(s.skill_name),'') is null) then raise exception 'Skill records are incomplete.'; end if;
  if not exists(select 1 from public.hr_recruitment_job_documents d where d.application_id=app.id and d.document_type='photograph' and d.mime_type in ('image/jpeg','image/png')) or not exists(select 1 from public.hr_recruitment_job_documents d where d.application_id=app.id and d.document_type='cv') or not exists(select 1 from public.hr_recruitment_job_documents d where d.application_id=app.id and d.document_type='nid_copy') then raise exception 'Required documents are incomplete.'; end if;
  if nullif(trim(app.passport_number),'') is not null and not exists(select 1 from public.hr_recruitment_job_documents d where d.application_id=app.id and d.document_type='passport_copy') then raise exception 'Passport copy is required.'; end if;
  perform public.attach_hr_recruitment_signed_document(app, 'applicant_signed', requested_document_id, requested_file_name, requested_file_bytes);
  if app.status = 'SUBMITTED' then
    update public.hr_recruitment_job_applications set applicant_signed_at=now(), updated_at=now() where id=app.id;
    return app.application_number;
  end if;
  insert into public.hr_recruitment_job_number_sequences(application_year,last_number) values(v_application_year,1) on conflict(application_year) do update set last_number=public.hr_recruitment_job_number_sequences.last_number+1 returning last_number into sequence_value;
  generated:=format('JOB-%s-%s',v_application_year,lpad(sequence_value::text,4,'0'));
  update public.hr_recruitment_job_applications set status='SUBMITTED',application_number=generated,information_confirmed=true,submitted_at=now(),applicant_signed_at=now(),updated_at=now() where id=app.id and status='DRAFT';
  return generated;
end $$;

create function public.verify_hr_recruitment_job_application(actor_id uuid, application_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare application public.hr_recruitment_job_applications%rowtype;
begin
  perform public.assert_actor_permission(actor_id,'hr.manage_recruitment');
  select * into application from public.hr_recruitment_job_applications where id=application_id for update;
  if application.status='VERIFIED' then return; end if;
  if application.status is distinct from 'SUBMITTED' or application.applicant_signed_at is null then
    raise exception 'An applicant-signed submission is required before verification.';
  end if;
  update public.hr_recruitment_job_applications
    set status='VERIFIED', verified_at=now(), verified_by=actor_id, updated_at=now() where id=application.id;
end $$;

create function public.approve_hr_recruitment_job_application(
  actor_id uuid, application_id uuid, requested_probation_end date, requested_employment_type text,
  requested_document_id uuid, requested_file_name text, requested_file_bytes bigint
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
  select * into application from public.hr_recruitment_job_applications where id=application_id for update;
  if application.status='APPROVED' then return application.employee_record_id; end if;
  if application.status is distinct from 'VERIFIED' or application.applicant_signed_at is null then
    raise exception 'Verify the applicant-signed application before approval.';
  end if;

  select * into candidate from public.profiles where id=application.profile_id for update;
  if candidate.status is distinct from 'active' or candidate.archived_at is not null
      or candidate.role not in ('employee','admin') then
    raise exception 'An active staff account is required for onboarding.';
  end if;
  select * into employee from public.hr_employee_records where profile_id=candidate.id for update;
  employee_id := employee.id;
  if employee_id is null then
    if candidate.role <> 'employee' then
      raise exception 'New trainees need an active Employee account.';
    end if;
    if requested_probation_end is null or requested_probation_end < start_day then
      raise exception 'Choose a probation end date on or after the start date.';
    end if;
    employee_id := public.create_hr_employee(
      actor_id,candidate.id,null,application.position_applied_for,requested_employment_type,
      start_day,null,null,null,application.salary_currency
    );
    update public.hr_employee_records set employment_status='probation',probation_end_date=requested_probation_end,
      emergency_contact_name=application.emergency_contact_name,emergency_contact_phone=application.emergency_contact_phone
      where id=employee_id;
    insert into public.hr_employee_profiles
      (employee_record_id,preferred_name,date_of_birth,gender,nationality,national_id,passport_number,
       personal_email,personal_phone,present_address,permanent_address,marital_status,updated_by)
    values (
      employee_id,application.full_name,application.date_of_birth,
      case lower(application.gender) when 'boy' then 'male' when 'male' then 'male'
        when 'girl' then 'female' when 'female' then 'female'
        when 'prefer not to say' then 'prefer_not_to_say' end,
      application.nationality,application.nid_number,application.passport_number,application.email,application.phone,
      application.present_address,application.permanent_address,application.marital_status,actor_id
    );
  elsif employee.archived_at is not null or employee.employment_status='terminated' then
    raise exception 'Resolve the existing archived or terminated HR record before approval.';
  end if;

  perform public.attach_hr_recruitment_signed_document(application,'hr_signed',requested_document_id,requested_file_name,requested_file_bytes);
  update public.hr_recruitment_job_applications set status='APPROVED',employee_record_id=employee_id,
    approved_at=now(),approved_by=actor_id,updated_at=now() where id=application.id;
  insert into public.audit_logs(actor_id,actor_role,target_profile_id,action,module,entity_type,entity_id,description,new_values)
  select actor_id,p.role,candidate.id,'hr.recruitment_approved','hr','recruitment_application',application.id::text,
    'Recruitment approved with the HR-signed and sealed application.',jsonb_build_object('employee_record_id',employee_id)
  from public.profiles p where p.id=actor_id;
  return employee_id;
end $$;

revoke all on function public.finalize_hr_recruitment_job_application(uuid,uuid,boolean,bigint,uuid,text,bigint),
  public.verify_hr_recruitment_job_application(uuid,uuid),
  public.approve_hr_recruitment_job_application(uuid,uuid,date,text,uuid,text,bigint)
from public,anon,authenticated;
grant execute on function public.finalize_hr_recruitment_job_application(uuid,uuid,boolean,bigint,uuid,text,bigint),
  public.verify_hr_recruitment_job_application(uuid,uuid),
  public.approve_hr_recruitment_job_application(uuid,uuid,date,text,uuid,text,bigint)
to service_role;

update public.permissions set description='View and verify signed Recruitment applications. Employee management access is also required to approve onboarding.'
where key='hr.manage_recruitment';

notify pgrst,'reload schema';
