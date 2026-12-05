begin;

create function public.sen_checkout_portal_allowed(requested_profile_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select case
    -- The website's service calls already check the signed-in portal and owner.
    when auth.role()='service_role' then exists (
      select 1 from public.profiles p where p.id=requested_profile_id
        and p.status='active' and p.archived_at is null
    )
    else coalesce(auth.uid()=requested_profile_id and public.current_sen_portal_role() in ('customer','admin'),false)
  end
$$;

revoke all on function public.sen_checkout_portal_allowed(uuid) from public, anon, authenticated;

-- Change only the role condition, retaining the installed checkout, stock and payment logic.
do $$
declare
  target regprocedure;
  definition text;
  role_condition constant text := 'role in[[:space:]]*\(''customer'',[[:space:]]*''admin''\)';
begin
  foreach target in array array[
    'public.customer_checkout_cart(uuid,uuid,text)'::regprocedure,
    'public.customer_checkout_cart_cod(uuid,uuid,text,text,text)'::regprocedure,
    'public.customer_checkout_eps_order(uuid,uuid,text,text,text,uuid,text,numeric,uuid,uuid,integer,jsonb)'::regprocedure,
    'public.begin_eps_payment(uuid,uuid,text)'::regprocedure
  ] loop
    definition := pg_get_functiondef(target);
    if regexp_count(definition,role_condition)<>1 then
      raise exception 'Check the existing portal condition in % before applying this migration',target;
    end if;
    execute regexp_replace(definition,role_condition,'public.sen_checkout_portal_allowed(actor_profile_id)');
  end loop;

  target := 'public.create_rmb_customer_request(uuid,uuid,jsonb)'::regprocedure;
  definition := pg_get_functiondef(target);
  if regexp_count(definition,'role = ''customer''')<>1 then
    raise exception 'Check the existing customer condition in % before applying this migration',target;
  end if;
  execute replace(definition,'role = ''customer''','public.current_sen_portal_role() = ''customer''');
end $$;

notify pgrst, 'reload schema';
commit;
