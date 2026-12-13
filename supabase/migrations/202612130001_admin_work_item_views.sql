begin;

create table public.admin_work_item_views (
  module text not null check (module in ('orders', 'support', 'quotations', 'purchasing')),
  item_id uuid not null,
  viewed_revision timestamptz not null,
  viewed_at timestamptz not null default now(),
  viewed_by uuid references public.profiles(id) on delete set null,
  primary key (module, item_id)
);

alter table public.admin_work_item_views enable row level security;
revoke all on table public.admin_work_item_views from public, anon, authenticated;
grant select, insert, update on table public.admin_work_item_views to service_role;

create view public.admin_pending_work_items with (security_invoker = true) as
select 'orders'::text as module, id, '-infinity'::timestamptz as revision
from public.sales_orders
where status in ('draft', 'confirmed', 'processing', 'partially_allocated', 'allocated', 'packing', 'partially_shipped')
union all
select 'support', id, last_message_at
from public.support_conversations
where status in ('open', 'waiting_sen')
union all
select 'quotations', id, '-infinity'::timestamptz
from public.quotation_requests
where status in ('submitted', 'reviewing')
union all
select 'purchasing', id, '-infinity'::timestamptz
from public.purchase_orders
where status in ('draft', 'pending_approval', 'approved', 'ordered', 'ready_for_shipment', 'shipped', 'received', 'partially_received');

revoke all on table public.admin_pending_work_items from public, anon, authenticated;
grant select on table public.admin_pending_work_items to service_role;

create function public.admin_unviewed_work_counts()
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'orders', count(*) filter (where pending.module = 'orders'),
    'support', count(*) filter (where pending.module = 'support'),
    'quotations', count(*) filter (where pending.module = 'quotations'),
    'purchasing', count(*) filter (where pending.module = 'purchasing')
  )
  from public.admin_pending_work_items as pending
  where not exists (
    select 1
    from public.admin_work_item_views as viewed
    where viewed.module = pending.module
      and viewed.item_id = pending.id
      and viewed.viewed_revision >= pending.revision
  );
$$;

create function public.record_admin_work_item_view(
  actor_id uuid, requested_module text, requested_id uuid, displayed_message_at timestamptz
)
returns boolean
language sql volatile set search_path = ''
as $$
  with marked as (
    insert into public.admin_work_item_views as viewed (module, item_id, viewed_revision, viewed_by)
    select pending.module, pending.id, pending.revision, actor.id
    from public.admin_pending_work_items as pending
    join public.profiles as actor on actor.id = actor_id
      and actor.role = 'admin' and actor.status = 'active' and actor.archived_at is null
    where pending.module = requested_module and pending.id = requested_id
      and pending.revision = coalesce(displayed_message_at, '-infinity'::timestamptz)
    on conflict (module, item_id) do update
      set viewed_revision = excluded.viewed_revision, viewed_at = now(), viewed_by = excluded.viewed_by
      where viewed.viewed_revision < excluded.viewed_revision
    returning 1
  )
  select exists(select 1 from marked);
$$;

revoke all on function public.admin_unviewed_work_counts() from public, anon, authenticated;
revoke all on function public.record_admin_work_item_view(uuid, text, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_unviewed_work_counts() to service_role;
grant execute on function public.record_admin_work_item_view(uuid, text, uuid, timestamptz) to service_role;

commit;
