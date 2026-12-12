begin;

alter table public.public_website_pages drop constraint public_website_pages_page_check;
alter table public.public_website_pages add constraint public_website_pages_page_check
  check (page in ('home', 'header', 'about', 'network', 'contact'));
insert into public.public_website_pages (page) values ('header'), ('network');

update storage.buckets
set allowed_mime_types = array['image/jpeg', 'image/webp']
where id = 'public-website-media';

notify pgrst, 'reload schema';
commit;
