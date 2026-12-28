begin;

-- A status lookup may have no event time. Keep that observation separate from
-- the actual scan log. Never change sales, stock or payment state here.
create table public.steadfast_tracking_cache (
  order_id uuid primary key references public.order_courier_deliveries(order_id) on delete cascade,
  tracking_code text not null,
  consignment_id text,
  checked_at timestamptz not null,
  status_checked_at timestamptz,
  delivery_status text not null default '',
  history jsonb not null default '[]' check (jsonb_typeof(history) = 'array')
);
alter table public.steadfast_tracking_cache enable row level security;
revoke all on table public.steadfast_tracking_cache from public,anon,authenticated;
grant select,insert,update on table public.steadfast_tracking_cache to service_role;
notify pgrst,'reload schema';

commit;
