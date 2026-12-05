create table public.hr_weekend_overtime (
  employee_record_id uuid not null references public.hr_employee_records(id),
  work_date date not null,
  check_in timestamptz not null,
  approved_by uuid not null references public.profiles(id),
  approved_at timestamptz not null default now(),
  primary key (employee_record_id, work_date)
);

alter table public.hr_weekend_overtime enable row level security;
revoke all on public.hr_weekend_overtime from public, anon, authenticated;
grant select on public.hr_weekend_overtime to service_role;

create function public.approve_hr_weekend_overtime(actor_profile_id uuid, requested_employee_id uuid, requested_work_date date)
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
    or attendance.check_in is null or attendance.work_date>(now() at time zone attendance.timezone)::date
    or attendance.status not in ('present','late','half_day','remote','overtime','holiday_overtime')
    or not exists (
      select 1 from public.hr_employee_work_schedules schedule
      where schedule.employee_record_id=employee.id and schedule.weekday=extract(dow from attendance.work_date)
        and not schedule.is_working
    ) then raise exception 'Select a weekly off day with an attendance punch'; end if;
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

create function public.hr_weekend_overtime_for_period(requested_employee_id uuid, period_start date, period_end date)
returns table(amount numeric, work_dates text) language sql stable set search_path='' as $$
  select coalesce(sum(round(employee.base_salary /
      extract(day from (date_trunc('month', overtime.work_date) + interval '1 month -1 day')),2)),0),
    string_agg(to_char(overtime.work_date,'YYYY-MM-DD'), ', ' order by overtime.work_date)
  from public.hr_weekend_overtime overtime
  join public.hr_employee_records employee on employee.id=overtime.employee_record_id
  where overtime.employee_record_id=requested_employee_id and overtime.work_date between period_start and period_end
    and employee.base_salary>0;
$$;

create function public.hr_payroll_quote_with_overtime(
  actor_profile_id uuid, requested_employee_id uuid, effective_date date, requested_currency text,
  base numeric, allowance numeric, bonus numeric, manual numeric, excluded_payroll_id uuid,
  period_start date, period_end date
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  quote jsonb;
  overtime record;
begin
  quote := public.hr_payroll_quote_v1(actor_profile_id, requested_employee_id, effective_date, requested_currency,
    base, allowance, bonus, manual, excluded_payroll_id);
  if period_start is null or period_end is null or period_start>period_end then raise exception 'Choose a valid salary period'; end if;
  select * into overtime from public.hr_weekend_overtime_for_period(requested_employee_id,period_start,period_end);
  return quote || jsonb_build_object(
    'overtime', overtime.amount, 'overtime_dates', overtime.work_dates,
    'gross', (quote->>'gross')::numeric+overtime.amount, 'net', (quote->>'net')::numeric+overtime.amount);
end $$;

create function public.guard_hr_payroll_overtime_approval()
returns trigger language plpgsql set search_path='' as $$
declare
  overtime record;
  saved_amount numeric;
  saved_dates text;
begin
  if old.status='draft' and new.status='approved' then
    select * into overtime from public.hr_weekend_overtime_for_period(new.employee_record_id,new.period_start,new.period_end);
    select coalesce(sum(amount),0), max(notes) into saved_amount, saved_dates from public.hr_payroll_components
      where payroll_record_id=new.id and component_type='earning' and name='Approved weekend overtime';
    if overtime.amount is distinct from saved_amount
      or (overtime.amount>0 and overtime.work_dates is distinct from saved_dates) then
      raise exception 'Approved overtime changed. Save & recalculate this Draft before approving payroll';
    end if;
  end if;
  return new;
end $$;

create trigger guard_hr_payroll_overtime_approval before update of status on public.hr_payroll_records
  for each row execute function public.guard_hr_payroll_overtime_approval();

revoke all on function public.approve_hr_weekend_overtime(uuid,uuid,date),
  public.hr_weekend_overtime_for_period(uuid,date,date),
  public.hr_payroll_quote_with_overtime(uuid,uuid,date,text,numeric,numeric,numeric,numeric,uuid,date,date),
  public.guard_hr_payroll_overtime_approval() from public, anon, authenticated;
grant execute on function public.approve_hr_weekend_overtime(uuid,uuid,date),
  public.hr_payroll_quote_with_overtime(uuid,uuid,date,text,numeric,numeric,numeric,numeric,uuid,date,date) to service_role;

-- Include approved overtime in both scheduled and manually saved Drafts.
create or replace function public.save_hr_payroll_draft_v1(actor_profile_id uuid, requested_employee_id uuid,
  requested_start date, requested_end date, requested_base numeric, requested_allowance numeric,
  requested_bonus numeric, requested_manual numeric, requested_currency text, requested_effective date,
  date_confirmed boolean, requested_notes text, requested_payroll_id uuid default null,
  expected_updated_at timestamptz default null)
returns uuid language plpgsql volatile security definer set search_path='' as $$
declare employee public.hr_employee_records%rowtype; payroll public.hr_payroll_records%rowtype;
  payroll_id uuid:=coalesce(requested_payroll_id,gen_random_uuid()); previous_context text;
  plan jsonb; item jsonb; component_id uuid; automatic numeric; gross numeric; plan_hash text; overtime record;
begin
  perform public.assert_hr_admin(actor_profile_id);
  if date_confirmed is distinct from true or requested_effective is null or not isfinite(requested_effective)
    or requested_effective not between '1900-01-01'::date and '9999-12-31'::date then raise exception 'Explicitly confirm a valid payment effective date'; end if;
  if requested_start is null or requested_end is null or not isfinite(requested_start) or not isfinite(requested_end)
    or requested_start>requested_end or requested_start<'1900-01-01'::date or requested_end>'9999-12-31'::date then raise exception 'Invalid salary period'; end if;
  if requested_base is null or requested_allowance is null or requested_bonus is null or requested_manual is null
    or least(requested_base,requested_allowance,requested_bonus,requested_manual)<0
    or greatest(requested_base,requested_allowance,requested_bonus,requested_manual)>=1e14
    or requested_base<>round(requested_base,2) or requested_allowance<>round(requested_allowance,2)
    or requested_bonus<>round(requested_bonus,2) or requested_manual<>round(requested_manual,2)
    or requested_base::text in ('NaN','Infinity','-Infinity') or requested_allowance::text in ('NaN','Infinity','-Infinity')
    or requested_bonus::text in ('NaN','Infinity','-Infinity') or requested_manual::text in ('NaN','Infinity','-Infinity') then raise exception 'Invalid payroll money: use nonnegative amounts with at most two decimal places'; end if;
  select * into employee from public.hr_employee_records where id=requested_employee_id and archived_at is null for update;
  if employee.id is null then raise exception 'Employee enrollment not found'; end if;
  if employee.base_salary is null then raise exception 'No enrolled base salary. Review employee enrollment before payroll'; end if;
  if requested_currency is distinct from employee.salary_currency then raise exception 'Payroll currency must match the enrolled salary currency'; end if;
  if employee.hire_date is null or requested_start<employee.hire_date then raise exception 'Salary period cannot precede verified employment'; end if;
  if (employee.termination_date is not null and requested_end>employee.termination_date)
    or (employee.employment_status='terminated' and employee.termination_date is null) then
    raise exception 'Review verified employment end before creating this salary period';
  end if;
  if exists(select 1 from public.hr_payroll_records p where p.employee_record_id=employee.id
    and p.id is distinct from requested_payroll_id and p.status<>'cancelled'
    and daterange(p.period_start,p.period_end,'[]') && daterange(requested_start,requested_end,'[]')) then
    raise exception 'Payroll periods overlap an existing active payroll';
  end if;
  if (requested_base<>employee.base_salary or requested_start<>date_trunc('month',requested_start)::date
    or requested_end<>(requested_start+interval '1 month -1 day')::date
    or (requested_payroll_id is null and public.hr_payroll_autofill_v1(actor_profile_id,employee.id)->>'review_reason' is not null))
    and char_length(trim(coalesce(requested_notes,'')))<10 then raise exception 'Manual review reason is required for salary adjustments or ambiguous payroll history'; end if;
  if requested_payroll_id is not null then
    select * into payroll from public.hr_payroll_records where id=payroll_id for update;
    if payroll.id is null or payroll.employee_record_id<>employee.id or payroll.status<>'draft' then raise exception 'Only this employee''s Draft payroll can be recalculated'; end if;
    if expected_updated_at is distinct from payroll.updated_at then raise exception 'Payroll changed: refresh before recalculating'; end if;
    if exists(select 1 from public.hr_payroll_components c where c.payroll_record_id=payroll.id and (
      (c.name in ('Allowance','Bonus','Approved weekend overtime') and c.component_type<>'earning')
      or (c.name='Deduction' and c.component_type<>'deduction')
      or (c.name not in ('Allowance','Bonus','Deduction','Approved weekend overtime') and not exists(
        select 1 from public.payroll_receivable_deductions d where d.payroll_record_id=payroll.id
          and d.payroll_component_id=c.id and d.status='draft' and c.component_type='deduction'))
    )) then raise exception 'Unrecognized legacy payroll components: manual review required; no adjustments were removed'; end if;
  end if;
  -- Stable account locks serialize all reservation and repayment decisions with
  -- the existing manual repayment RPC (which also locks the account).
  perform 1 from public.receivable_accounts where employee_record_id=employee.id
    and category in ('employee_loan','salary_advance') order by id for update;
  plan:=public.hr_payroll_plan_v1(actor_profile_id,employee.id,requested_effective,requested_currency,payroll_id);
  select coalesce(sum((value->>'amount')::numeric),0) into automatic from jsonb_array_elements(plan);
  select * into overtime from public.hr_weekend_overtime_for_period(employee.id,requested_start,requested_end);
  gross:=requested_base+requested_allowance+requested_bonus+overtime.amount;
  if gross<automatic+requested_manual then raise exception 'Deductions cannot make net salary negative'; end if;
  previous_context:=coalesce(current_setting('app.payroll_v1_id',true),'');
  perform set_config('app.payroll_v1_id',payroll_id::text,true);
  if requested_payroll_id is null then
    insert into public.hr_payroll_records(id,employee_record_id,period_start,period_end,base_salary,gross_pay,deductions,net_pay,currency,status,notes,created_by,payment_effective_date)
    values(payroll_id,employee.id,requested_start,requested_end,requested_base,gross,automatic+requested_manual,gross-automatic-requested_manual,requested_currency,'draft',requested_notes,actor_profile_id,requested_effective);
  else
    delete from public.payroll_receivable_deductions where payroll_record_id=payroll_id;
    delete from public.hr_payroll_components where payroll_record_id=payroll_id;
    update public.hr_payroll_records set period_start=requested_start,period_end=requested_end,base_salary=requested_base,
      gross_pay=gross,deductions=automatic+requested_manual,net_pay=gross-automatic-requested_manual,
      notes=requested_notes,payment_effective_date=requested_effective,updated_at=clock_timestamp() where id=payroll_id;
  end if;
  insert into public.hr_payroll_components(payroll_record_id,component_type,name,amount)
    select payroll_id,t.kind,t.name,t.amount from (values ('earning','Allowance',requested_allowance),('earning','Bonus',requested_bonus),('deduction','Deduction',requested_manual)) t(kind,name,amount) where t.amount>0;
  if overtime.amount>0 then
    insert into public.hr_payroll_components(payroll_record_id,component_type,name,amount,notes)
    values(payroll_id,'earning','Approved weekend overtime',overtime.amount,overtime.work_dates);
  end if;
  plan_hash:=md5(payroll_id::text||requested_effective::text||plan::text);
  for item in select value from jsonb_array_elements(plan) loop
    insert into public.hr_payroll_components(payroll_record_id,component_type,name,amount,notes)
      values(payroll_id,'deduction','Loan installment — '||(item->>'reference'),(item->>'amount')::numeric,'Installment '||(item->>'installment_number')||'; effective '||requested_effective::text) returning id into component_id;
    insert into public.payroll_receivable_deductions(payroll_record_id,receivable_account_id,payroll_component_id,planned_deduction_amount,
      operation_id,plan_hash,status,created_by,updated_by,installment_id,installment_number,installment_due_date,original_installment_amount,outstanding_at_plan)
    values(payroll_id,(item->>'account_id')::uuid,component_id,(item->>'amount')::numeric,gen_random_uuid(),plan_hash,'draft',actor_profile_id,actor_profile_id,
      (item->>'installment_id')::uuid,(item->>'installment_number')::integer,(item->>'due_date')::date,(item->>'original_amount')::numeric,(item->>'outstanding')::numeric);
  end loop;
  insert into public.audit_logs(actor_id,actor_role,action,module,entity_type,entity_id,description,old_values,new_values)
    values(actor_profile_id,'admin',case when requested_payroll_id is null then 'hr.payroll_created' else 'hr.payroll_recalculated' end,
      'hr','hr_payroll_record',payroll_id::text,'Admin confirmed effective date; Draft reserved installments without financial posting.',
      case when requested_payroll_id is not null then to_jsonb(payroll) end,
      jsonb_build_object('payment_effective_date',requested_effective,'automatic_deduction',automatic,'manual_deduction',requested_manual,'plan_hash',plan_hash,'overtime_amount',overtime.amount,'overtime_dates',overtime.work_dates,'review_reason',requested_notes));
  perform set_config('app.payroll_v1_id',previous_context,true);
  return payroll_id;
end $$;
