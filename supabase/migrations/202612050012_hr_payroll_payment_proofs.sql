create table public.hr_payroll_payment_proofs (
  id uuid primary key default gen_random_uuid(),
  payroll_record_id uuid not null references public.hr_payroll_records(id),
  storage_path text not null unique,
  file_name text not null check (length(file_name) between 1 and 120),
  content_type text not null check (content_type in ('application/pdf','image/jpeg','image/png','image/webp')),
  byte_size integer not null check (byte_size between 1 and 10485760),
  uploaded_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create index hr_payroll_payment_proofs_payroll_idx on public.hr_payroll_payment_proofs(payroll_record_id);
alter table public.hr_payroll_payment_proofs enable row level security;
revoke all on public.hr_payroll_payment_proofs from public, anon, authenticated;
grant select on public.hr_payroll_payment_proofs to service_role;

create function public.mark_hr_payroll_paid_with_receivables_and_proofs(
  actor_profile_id uuid, requested_payroll_id uuid, requested_operation_id uuid, requested_proofs jsonb
) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
  result jsonb;
  path_prefix text := 'payroll/' || requested_payroll_id || '/' || requested_operation_id || '/';
begin
  perform public.assert_hr_admin(actor_profile_id);
  if jsonb_typeof(requested_proofs) is distinct from 'array' then
    raise exception 'Attach payment proof before marking payroll paid';
  end if;
  if jsonb_array_length(requested_proofs) not between 1 and 20 then
    raise exception 'Attach between 1 and 20 payment proof files';
  end if;

  result := public.mark_hr_payroll_paid_with_receivables(actor_profile_id, requested_payroll_id, requested_operation_id);
  if (result->>'replayed')::boolean then
    raise exception 'Payroll is already marked paid. Refresh to view the record';
  end if;

  insert into public.hr_payroll_payment_proofs (payroll_record_id, storage_path, file_name, content_type, byte_size, uploaded_by)
  select requested_payroll_id,
    path_prefix || proof.object_id::text, proof.file_name, proof.content_type, proof.byte_size, actor_profile_id
  from jsonb_to_recordset(requested_proofs) as proof(object_id uuid, file_name text, content_type text, byte_size integer);
  return result;
end $$;

-- All application Paid requests go through the proof-aware transaction.
revoke execute on function public.mark_hr_payroll_paid_with_receivables(uuid,uuid,uuid) from service_role;
revoke all on function public.mark_hr_payroll_paid_with_receivables_and_proofs(uuid,uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.mark_hr_payroll_paid_with_receivables_and_proofs(uuid,uuid,uuid,jsonb) to service_role;

create function public.payroll_voucher_whatsapp_recipient(requested_payroll_id uuid)
returns table(profile_id uuid, full_name text, recipient text, period_end date, status text)
language sql stable set search_path='' as $$
  select employee.profile_id, coalesce(nullif(person.full_name,''), employee.employee_number),
    phone.recipient, payroll.period_end, payroll.status::text
  from public.hr_payroll_records payroll
  join public.hr_employee_records employee on employee.id=payroll.employee_record_id
  join public.profiles person on person.id=employee.profile_id
  left join public.hr_employee_profiles personal on personal.employee_record_id=employee.id
  cross join lateral (
    select public.company_whatsapp_phone(coalesce(nullif(trim(personal.personal_phone),''), person.phone)) as recipient
  ) phone
  where payroll.id=requested_payroll_id and phone.recipient is not null and person.archived_at is null
    and not exists (
      select 1 from public.profiles other
      where other.id<>person.id and other.archived_at is null and public.company_whatsapp_phone(other.phone)=phone.recipient
    ) and not exists (
      select 1 from public.hr_employee_profiles other
      join public.hr_employee_records other_employee on other_employee.id=other.employee_record_id
      where other_employee.id<>employee.id and other_employee.archived_at is null
        and public.company_whatsapp_phone(other.personal_phone)=phone.recipient
    );
$$;

revoke all on function public.payroll_voucher_whatsapp_recipient(uuid) from public, anon, authenticated;
grant execute on function public.payroll_voucher_whatsapp_recipient(uuid) to service_role;
