begin;

create function public.staff_role_for_sign_in_email(requested_email text)
returns text language sql stable security definer set search_path = '' as $$
  select p.role::text
  from auth.users u
  join public.profiles p on p.id = u.id
  where lower(u.email) = requested_email
    and p.role in ('admin', 'employee')
    and p.status = 'active' and p.archived_at is null
  limit 1
$$;

revoke all on function public.staff_role_for_sign_in_email(text) from public, anon, authenticated;
grant execute on function public.staff_role_for_sign_in_email(text) to service_role;

alter table public.customer_email_sign_in_codes
  add column failed_attempts integer not null default 0,
  add column failure_window_started_at timestamptz;

create or replace function public.issue_customer_email_sign_in_code(
  requested_email text, requested_challenge uuid, requested_hash text
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  issued_at timestamptz := now();
begin
  delete from public.customer_email_sign_in_codes
  where email in (select email from public.customer_email_sign_in_codes
    where sent_at < issued_at - interval '1 day' order by sent_at limit 100);

  insert into public.customer_email_sign_in_codes as codes
    (email, challenge_id, code_hash, sent_at, window_started_at, sends)
  values (requested_email, requested_challenge, requested_hash, issued_at, issued_at, 1)
  on conflict (email) do update set
    challenge_id = excluded.challenge_id, code_hash = excluded.code_hash,
    sent_at = issued_at, attempts = 0, used = false,
    window_started_at = case when codes.window_started_at <= issued_at - interval '15 minutes'
      then issued_at else codes.window_started_at end,
    sends = case when codes.window_started_at <= issued_at - interval '15 minutes' then 1 else codes.sends + 1 end
  where codes.sent_at <= issued_at - interval '1 minute'
    and (codes.sends < 5 or codes.window_started_at <= issued_at - interval '15 minutes')
    and (codes.failed_attempts < 5 or codes.failure_window_started_at <= issued_at - interval '1 hour');
  return found;
end;
$$;

-- A replacement code changes the challenge but keeps the mailbox's attempt budget.
create or replace function public.consume_customer_email_sign_in_code(requested_challenge uuid, requested_hash text)
returns text language sql security definer set search_path = '' as $$
  update public.customer_email_sign_in_codes as codes
  set attempts = attempts + 1,
      used = (codes.code_hash = requested_hash),
      failed_attempts = case
        when codes.code_hash = requested_hash then 0
        when failure_window_started_at is null or failure_window_started_at <= now() - interval '1 hour' then 1
        else failed_attempts + 1
      end,
      failure_window_started_at = case
        when codes.code_hash = requested_hash then null
        when failure_window_started_at is null or failure_window_started_at <= now() - interval '1 hour' then now()
        else failure_window_started_at
      end
  where challenge_id = requested_challenge and not used and attempts < 5
    and sent_at > now() - interval '5 minutes'
    and (failed_attempts < 5 or failure_window_started_at <= now() - interval '1 hour')
  returning case when used then email else null end
$$;

notify pgrst, 'reload schema';
commit;
