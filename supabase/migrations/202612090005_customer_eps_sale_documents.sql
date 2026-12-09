begin;

-- EPS posts the Sales payment and its receipt before moving the attempt to paid.
-- Reuse the normal Sales invoice snapshot without finalizing warehouse stock out.
create function public.issue_invoice_for_paid_eps_order()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  receiver uuid;
begin
  if exists (
    select 1 from public.sale_documents
    where order_id = new.order_id and document_type = 'invoice'
  ) then return new; end if;
  select p.received_by into receiver
  from public.sale_payments p
  where p.id = new.sale_payment_id and p.order_id = new.order_id and p.status = 'received';
  if receiver is not null then
    perform public.generate_sale_document(receiver, new.order_id, 'invoice');
  end if;
  return new;
end;
$$;

revoke all on function public.issue_invoice_for_paid_eps_order() from public, anon, authenticated, service_role;

create trigger issue_invoice_for_paid_eps_order
after update of status on public.eps_payment_attempts
for each row when (new.status = 'paid' and old.status is distinct from new.status and not new.test_mode)
execute function public.issue_invoice_for_paid_eps_order();

commit;
