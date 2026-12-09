-- Keep each saved design and select the latest version of each document.
create table public.hr_recruitment_document_templates (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('application','id-card','visiting-card')),
  version integer not null check (version > 0),
  name text not null check (char_length(name) between 1 and 80),
  design jsonb not null default '{}'::jsonb check (jsonb_typeof(design)='object'),
  artwork_png text check (artwork_png is null or char_length(artwork_png) between 1 and 1400000),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique(kind,version)
);

alter table public.hr_recruitment_document_templates enable row level security;
revoke all on public.hr_recruitment_document_templates from public, anon, authenticated;
grant select, insert on public.hr_recruitment_document_templates to service_role;

insert into public.hr_recruitment_document_templates(kind, version, name) values
  ('application', 1, 'SEN standard application'),
  ('id-card', 1, 'SEN standard employee ID card'),
  ('visiting-card', 1, 'SEN standard visiting card');

-- An application already printed for signature can be reprinted with that same layout.
alter table public.hr_recruitment_job_applications
  add column pdf_template_id uuid references public.hr_recruitment_document_templates(id) on delete restrict;

-- Recording a prepared PDF or its layout does not change the applicant's content revision.
create or replace function public.bump_hr_recruitment_core_revision() returns trigger
language plpgsql set search_path=public as $$
begin
  if old.status='DRAFT' and new.status='DRAFT'
    and (to_jsonb(old) - array['updated_at','signing_revision','prepared_revision','pdf_template_id'])
        is distinct from (to_jsonb(new) - array['updated_at','signing_revision','prepared_revision','pdf_template_id']) then
    new.signing_revision := old.signing_revision + 1;
  end if;
  return new;
end $$;

update public.hr_recruitment_job_applications
set pdf_template_id=(select id from public.hr_recruitment_document_templates where kind='application' and version=1)
where prepared_revision is not null or submitted_at is not null;

notify pgrst,'reload schema';
