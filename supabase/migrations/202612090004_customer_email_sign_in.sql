begin;

create table public.customer_email_sign_in_codes (
  email text primary key,
  challenge_id uuid not null unique,
  code_hash text not null,
  sent_at timestamptz not null,
  window_started_at timestamptz not null,
  sends integer not null,
  attempts integer not null default 0,
  used boolean not null default false
);
alter table public.customer_email_sign_in_codes enable row level security;
revoke all on public.customer_email_sign_in_codes from public, anon, authenticated, service_role;
create index customer_email_sign_in_codes_sent_at_idx on public.customer_email_sign_in_codes(sent_at);

create function public.issue_customer_email_sign_in_code(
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
    and (codes.sends < 5 or codes.window_started_at <= issued_at - interval '15 minutes');
  return found;
end;
$$;

create function public.consume_customer_email_sign_in_code(requested_challenge uuid, requested_hash text)
returns text language sql security definer set search_path = '' as $$
  update public.customer_email_sign_in_codes as codes
  set attempts = attempts + 1, used = (codes.code_hash = requested_hash)
  where challenge_id = requested_challenge and not used and attempts < 5
    and sent_at > now() - interval '5 minutes'
  returning case when used then email else null end
$$;

revoke all on function public.issue_customer_email_sign_in_code(text, uuid, text),
  public.consume_customer_email_sign_in_code(uuid, text) from public, anon, authenticated;
grant execute on function public.issue_customer_email_sign_in_code(text, uuid, text),
  public.consume_customer_email_sign_in_code(uuid, text) to service_role;

notify pgrst, 'reload schema';
commit;
