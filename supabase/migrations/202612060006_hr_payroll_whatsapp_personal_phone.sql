create or replace function public.payroll_voucher_whatsapp_recipient(requested_payroll_id uuid)
returns table(profile_id uuid, full_name text, recipient text, period_end date, status text)
language sql stable set search_path='' as $$
  select employee.profile_id, coalesce(nullif(person.full_name,''), employee.employee_number),
    phone.recipient, payroll.period_end, payroll.status::text
  from public.hr_payroll_records payroll
  join public.hr_employee_records employee on employee.id=payroll.employee_record_id
  join public.profiles person on person.id=employee.profile_id
  left join public.hr_employee_profiles personal on personal.employee_record_id=employee.id
  cross join lateral (
    select nullif(trim(personal.personal_phone),'') as personal_phone
  ) preferred
  cross join lateral (
    select public.company_whatsapp_phone(coalesce(preferred.personal_phone, person.phone)) as recipient
  ) phone
  where payroll.id=requested_payroll_id and phone.recipient is not null and person.archived_at is null
    -- An HR-maintained number takes precedence over numbers listed in Users.
    and (preferred.personal_phone is not null or not exists (
      select 1 from public.profiles other
      where other.id<>person.id and other.archived_at is null and public.company_whatsapp_phone(other.phone)=phone.recipient
    ))
    and not exists (
      select 1 from public.hr_employee_profiles other
      join public.hr_employee_records other_employee on other_employee.id=other.employee_record_id
      where other_employee.id<>employee.id and other_employee.archived_at is null
        and public.company_whatsapp_phone(other.personal_phone)=phone.recipient
    );
$$;
