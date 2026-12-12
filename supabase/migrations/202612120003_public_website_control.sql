begin;

create table public.public_website_pages (
  page text primary key check (page in ('home', 'about', 'contact')),
  draft jsonb not null default '{}' check (jsonb_typeof(draft) = 'object'),
  published jsonb not null default '{}' check (jsonb_typeof(published) = 'object'),
  previous_published jsonb check (jsonb_typeof(previous_published) = 'object'),
  revision integer not null default 0,
  published_at timestamptz
);

insert into public.public_website_pages (page) values ('home'), ('about'), ('contact');

alter table public.public_website_pages enable row level security;
revoke all on public.public_website_pages from public, anon, authenticated;
grant select, update on public.public_website_pages to authenticated;

create policy "Website admin reads content"
  on public.public_website_pages for select to authenticated
  using ((select public.is_current_user_admin()));

create policy "Website admin updates content"
  on public.public_website_pages for update to authenticated
  using ((select public.is_current_user_admin()))
  with check ((select public.is_current_user_admin()));

create function public.get_published_website_page(requested_page text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select published from public.public_website_pages where page = requested_page
$$;

revoke all on function public.get_published_website_page(text) from public, anon, authenticated;
grant execute on function public.get_published_website_page(text) to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('public-website-media', 'public-website-media', false, 300000, array['image/jpeg']);

notify pgrst, 'reload schema';
commit;
