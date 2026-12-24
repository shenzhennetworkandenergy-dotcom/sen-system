begin;
-- A grant is explicit. Being an ordinary staff member never confers brand access.
create table public.attara_owners (
  profile_id uuid primary key references public.profiles(id) on delete cascade
);
create table public.attara_editors (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.attara_owners(profile_id) on delete cascade,
  email text not null unique check (lower(email)=email),
  password_hash text not null,
  created_at timestamptz not null default now()
);
create table public.attara_sessions (
  digest text primary key,
  owner_id uuid not null references public.attara_owners(profile_id) on delete cascade,
  editor_id uuid references public.attara_editors(id) on delete cascade,
  expires_at timestamptz not null,
  ticket boolean not null default false
);
create table public.attara_pages (
  page_key text primary key,
  title text not null,
  body text not null,
  photo text,
  visible boolean not null default true,
  updated_at timestamptz not null default now()
);
create table public.attara_audit (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  editor_id uuid,
  operation text not null,
  target text not null,
  recorded_at timestamptz not null default now()
);
alter table public.attara_owners enable row level security;
alter table public.attara_editors enable row level security;
alter table public.attara_sessions enable row level security;
alter table public.attara_pages enable row level security;
alter table public.attara_audit enable row level security;
revoke all on public.attara_owners,public.attara_editors,public.attara_sessions,public.attara_pages,public.attara_audit from anon,authenticated,public;
grant all on public.attara_owners,public.attara_editors,public.attara_sessions,public.attara_pages,public.attara_audit to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('attara-pages','attara-pages',false,5242880,array['image/webp']);
-- Reuse an existing classification by name even where the legacy slug differs.
insert into public.customer_business_categories(name,slug)
select 'Fragrances & Perfumery','fragrances-perfumery'
where not exists (select 1 from public.customer_business_categories where lower(name)='fragrances & perfumery' or slug='fragrances-perfumery');
notify pgrst,'reload schema';
commit;
