begin;

do $migration$
declare
  eps_definition text := pg_catalog.pg_get_functiondef(
    'public.customer_checkout_eps_order(uuid,uuid,text,text,text,uuid,text,numeric,uuid,uuid,integer,jsonb)'::regprocedure
  );
  cod_definition text := pg_catalog.pg_get_functiondef(
    'public.customer_checkout_cart_cod(uuid,uuid,text,text,text)'::regprocedure
  );
  old_email text := $guard$  if requested_email is null
    or requested_email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$'$guard$;
  new_email text := $guard$  if nullif(trim(requested_email),'') is not null
    and requested_email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$'$guard$;
  old_address text := $guard$      if coalesce(trim(requested_new_address->>'recipient_name'),'')=''
        or coalesce(trim(requested_new_address->>'address_line_1'),'')=''
        or coalesce(trim(requested_new_address->>'city'),'')=''
        or coalesce(trim(requested_new_address->>'postal_code'),'')=''
        or coalesce(requested_new_address->>'country_code','') !~ '^[A-Z]{2}$'
      then
        raise exception 'Complete your shipping address';
      end if;
      insert into public.customer_addresses (
        profile_id,recipient_name,phone,address_line_1,city,postal_code,country_code,created_by,updated_by
      ) values (
        actor_profile_id,left(trim(requested_new_address->>'recipient_name'),160),trim(requested_phone),
        left(trim(requested_new_address->>'address_line_1'),240),left(trim(requested_new_address->>'city'),120),
        left(trim(requested_new_address->>'postal_code'),30),requested_new_address->>'country_code',
        actor_profile_id,actor_profile_id
      ) returning id into address_id;$guard$;
  new_address text := $guard$      if coalesce(trim(requested_new_address->>'recipient_name'),'')=''
        or coalesce(trim(requested_new_address->>'city'),'')=''
        or coalesce(requested_new_address->>'country_code','') !~ '^[A-Z]{2}$'
        or (requested_new_address->>'country_code'<>'BD' and (
          coalesce(trim(requested_new_address->>'address_line_1'),'')=''
          or coalesce(trim(requested_new_address->>'postal_code'),'')=''
        ))
      then
        raise exception 'Complete your shipping address';
      end if;
      insert into public.customer_addresses (
        profile_id,recipient_name,phone,address_line_1,city,postal_code,country_code,delivery_instructions,created_by,updated_by
      ) values (
        actor_profile_id,left(trim(requested_new_address->>'recipient_name'),160),trim(requested_phone),
        left(trim(coalesce(requested_new_address->>'address_line_1','')),240),left(trim(requested_new_address->>'city'),120),
        left(trim(requested_new_address->>'postal_code'),30),requested_new_address->>'country_code',
        left(trim(requested_new_address->>'delivery_instructions'),500),
        actor_profile_id,actor_profile_id
      ) returning id into address_id;$guard$;
  old_location text := $guard$    coalesce(trim(address_snapshot->>'city'),'')='' or coalesce(trim(address_snapshot->>'postal_code'),'')=''$guard$;
  new_location text := $guard$    coalesce(trim(address_snapshot->>'city'),'')='' or (
      address_snapshot->>'country_code' is distinct from 'BD' and coalesce(trim(address_snapshot->>'postal_code'),'')=''
    )$guard$;
begin
  if cardinality(string_to_array(eps_definition,old_email))<>2
    or cardinality(string_to_array(cod_definition,old_email))<>2
    or cardinality(string_to_array(eps_definition,old_address))<>2
    or cardinality(string_to_array(eps_definition,old_location))<>2 then
    raise exception 'Expected checkout shipping or email rules changed';
  end if;
  eps_definition := replace(eps_definition,old_email,new_email);
  eps_definition := replace(eps_definition,old_address,new_address);
  execute replace(eps_definition,old_location,new_location);
  execute replace(cod_definition,old_email,new_email);
end
$migration$;

commit;
