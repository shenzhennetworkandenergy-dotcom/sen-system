create table public.customer_account_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  requested_at timestamptz not null default now()
);

alter table public.customer_account_deletion_requests enable row level security;
revoke all on public.customer_account_deletion_requests from public, anon, authenticated;
grant select, insert on public.customer_account_deletion_requests to service_role;
