begin;

-- Existing paid amounts stay as recorded. The flat BDT rate is used when
-- creating or recalculating a Draft from approved weekly off-day punches.
create or replace function public.hr_weekend_overtime_for_period(requested_employee_id uuid, period_start date, period_end date)
returns table(amount numeric, work_dates text) language sql stable set search_path='' as $$
  select coalesce(sum(case when employee.salary_currency='BDT' then 800::numeric
      else round(employee.base_salary /
        extract(day from (date_trunc('month', overtime.work_date) + interval '1 month -1 day')),2) end),0),
    string_agg(to_char(overtime.work_date,'YYYY-MM-DD'), ', ' order by overtime.work_date)
  from public.hr_weekend_overtime overtime
  join public.hr_employee_records employee on employee.id=overtime.employee_record_id
  where overtime.employee_record_id=requested_employee_id and overtime.work_date between period_start and period_end
    and (employee.salary_currency='BDT' or employee.base_salary>0);
$$;

alter table public.hr_payroll_records add column voucher_loan_snapshot jsonb
  check (voucher_loan_snapshot is null or jsonb_typeof(voucher_loan_snapshot)='array');

-- Use the same FIFO installment allocation as Loans & Advances. On Paid, the
-- posting trigger captures the result while the loan account locks are held.
create function public.compute_hr_payroll_voucher_loans(requested_payroll_id uuid, posted boolean, historical_cutoff timestamptz)
returns jsonb language sql stable set search_path='' as $$
  with linked as (
    select account.id, account.receivable_number, account.category, account.currency, account.original_amount,
      link.installment_number, link.installment_due_date, link.original_installment_amount,
      case when posted then repayment.amount else link.planned_deduction_amount end as deduction
    from public.payroll_receivable_deductions link
    join public.hr_payroll_records payroll on payroll.id=link.payroll_record_id
    join public.receivable_accounts account on account.id=link.receivable_account_id
      and account.employee_record_id=payroll.employee_record_id and account.currency=payroll.currency
    left join public.receivable_transactions repayment on repayment.id=link.repayment_transaction_id
      and repayment.receivable_account_id=account.id and repayment.payroll_record_id=payroll.id
      and repayment.transaction_type='repayment' and repayment.direction='decrease'
    where payroll.id=requested_payroll_id and account.category in ('employee_loan','salary_advance')
      and (not posted and link.status in ('draft','approved') or posted and link.status='paid' and repayment.id is not null)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'reference', loan.receivable_number,
    'category', loan.category,
    'currency', loan.currency,
    'original_amount', loan.original_amount,
    'installment_number', loan.installment_number,
    'due_date', loan.installment_due_date,
    'installment_amount', loan.original_installment_amount,
    'deduction', loan.deduction,
    'before', greatest(movement.outstanding + case when posted then loan.deduction else 0 end,0),
    'after', greatest(movement.outstanding - case when posted then 0 else loan.deduction end,0),
    'total_installments', schedule.total,
    'remaining_installments', schedule.remaining,
    'stale', not posted and (movement.outstanding<loan.deduction or
      (loan.installment_number is not null and (
        schedule.next_installment is distinct from loan.installment_number or
        trunc(least(schedule.remaining_on_linked, movement.outstanding),2) is distinct from loan.deduction
      )))
  ) order by loan.receivable_number),'[]'::jsonb)
  from linked loan
  cross join lateral (
    select coalesce(sum(case tx.direction when 'increase' then tx.amount else -tx.amount end),0) as outstanding,
      greatest(coalesce(sum(case
        when tx.transaction_type in ('repayment','adjustment_decrease') then tx.amount
        when tx.transaction_type='reversal' and original.transaction_type in ('repayment','adjustment_decrease') then -tx.amount
        else 0 end),0),0) as recovered
    from public.receivable_transactions tx
    left join public.receivable_transactions original on original.id=tx.reversal_of_transaction_id
    where tx.receivable_account_id=loan.id
      and (historical_cutoff is null or tx.created_at<=historical_cutoff or tx.payroll_record_id=requested_payroll_id)
  ) movement
  cross join lateral (
    select count(*) as total,
      count(*) filter (where cumulative > movement.recovered + case when posted then 0 else loan.deduction end) as remaining,
      min(installment_number) filter (where cumulative > movement.recovered) as next_installment,
      max(least(amount_due,greatest(cumulative-movement.recovered,0)))
        filter (where installment_number=loan.installment_number) as remaining_on_linked
    from (
      select installment_number, amount_due, sum(amount_due) over(order by installment_number) as cumulative
      from public.receivable_installments
      where receivable_account_id=loan.id and (historical_cutoff is null or created_at<=historical_cutoff)
    ) installments
  ) schedule;
$$;

create function public.snapshot_hr_payroll_voucher_loans()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  new.voucher_loan_snapshot:=public.compute_hr_payroll_voucher_loans(new.id,true,null);
  return new;
end $$;

create trigger snapshot_hr_payroll_voucher_loans before update of status on public.hr_payroll_records
  for each row when (old.status='approved' and new.status='paid')
  execute function public.snapshot_hr_payroll_voucher_loans();

create function public.hr_payroll_voucher_loans(requested_payroll_id uuid)
returns jsonb language sql stable set search_path='' as $$
  select case
    when status='paid' then coalesce(voucher_loan_snapshot,
      case when paid_at is not null then public.compute_hr_payroll_voucher_loans(id,true,paid_at) end,'[]'::jsonb)
    when status in ('draft','approved') then public.compute_hr_payroll_voucher_loans(id,false,null)
    else '[]'::jsonb
  end
  from public.hr_payroll_records where id=requested_payroll_id;
$$;

revoke all on function public.compute_hr_payroll_voucher_loans(uuid,boolean,timestamptz),
  public.snapshot_hr_payroll_voucher_loans(), public.hr_payroll_voucher_loans(uuid) from public,anon,authenticated;
grant execute on function public.compute_hr_payroll_voucher_loans(uuid,boolean,timestamptz),
  public.hr_payroll_voucher_loans(uuid) to service_role;

notify pgrst, 'reload schema';
commit;
