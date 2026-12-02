begin;

create table public.monitor_cameras (
  id uuid primary key,
  name text not null check (char_length(trim(name)) between 2 and 80),
  section text not null check (char_length(trim(section)) between 2 and 60),
  source_type text not null check (source_type in ('ip', 'cctv', 'cloud')),
  publish_key_hash text not null check (publish_key_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create unique index monitor_cameras_section_name_key on public.monitor_cameras (lower(section), lower(name));
alter table public.monitor_cameras enable row level security;
revoke all on table public.monitor_cameras from public, anon, authenticated, service_role;
grant select on table public.monitor_cameras to service_role;

create function public.register_monitor_camera(
  actor_id uuid, camera_id uuid, camera_name text, camera_section text, camera_source text, camera_key_hash text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles
    where id = actor_id and role = 'admin' and status = 'active' and archived_at is null
  ) then
    raise exception 'Active administrator access required' using errcode = '42501';
  end if;

  insert into public.monitor_cameras (id, name, section, source_type, publish_key_hash, created_by)
  values (camera_id, trim(camera_name), trim(camera_section), camera_source, camera_key_hash, actor_id);

  insert into public.audit_logs (actor_id, actor_role, action, module, entity_type, entity_id, description, new_values)
  values (actor_id, 'admin', 'monitor.camera_registered', 'monitor_my_system', 'monitor_camera', camera_id::text,
    'Camera registered in Monitor My System',
    jsonb_build_object('name', trim(camera_name), 'section', trim(camera_section), 'source_type', camera_source));

  return camera_id;
end;
$$;

revoke all on function public.register_monitor_camera(uuid, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.register_monitor_camera(uuid, uuid, text, text, text, text) to service_role;
notify pgrst, 'reload schema';
commit;
