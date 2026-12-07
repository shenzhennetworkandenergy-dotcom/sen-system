begin;

-- HR review and staff quotation notices also use the customer notifications table.
alter table public.customer_notifications
  add column notification_portal text generated always as (
    case
      when left(entity_type, 3) = 'hr_' or left(href, 10) = '/employee/' then 'employee'
      when left(href, 7) = '/admin/' then 'staff'
      else 'customer'
    end
  ) stored not null;

alter policy "customers read own notifications" on public.customer_notifications using (
  profile_id = auth.uid()
  and (
    (notification_portal = 'customer' and public.current_sen_portal_role() in ('customer', 'admin'))
    or (notification_portal = 'employee' and public.current_sen_portal_role() = 'employee')
    or (notification_portal = 'staff' and public.current_sen_portal_role() in ('employee', 'admin'))
  )
);

-- Keep Cargo validation and ownership while checking the authenticated portal.
do $$
declare
  definition text := pg_get_functiondef('public.create_cargo_customer_request(uuid,jsonb)'::regprocedure);
  original_check constant text := 'id=actor_profile_id and role=''customer'' and status=''active''';
begin
  if regexp_count(definition, original_check) <> 1 then
    raise exception 'Unexpected customer authentication check in create_cargo_customer_request';
  end if;
  execute replace(definition, original_check,
    'id=actor_profile_id and public.current_sen_portal_role()=''customer''');
end;
$$;

notify pgrst, 'reload schema';
commit;
