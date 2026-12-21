-- Keep the existing 14 whole digits and allow six fractional digits for BDT conversions.
begin;

-- PostgreSQL requires detaching the column-specific trigger during the type change.
-- Reattach it in the same transaction, with its original function and column list.
drop trigger rmb_payment_jobs_set_financial_snapshot on public.rmb_payment_jobs;
alter table public.rmb_payment_jobs alter column foreign_amount type numeric(20,6);
create trigger rmb_payment_jobs_set_financial_snapshot
before insert or update of foreign_amount, agreed_bdt_rate, extra_service_applied,
  service_percentage, service_amount, adjusted_rmb_amount, calculated_bdt_payable
on public.rmb_payment_jobs
for each row execute function public.set_rmb_payment_financial_snapshot();

commit;
