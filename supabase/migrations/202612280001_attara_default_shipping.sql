-- Al Attara reuses the SEN address book. Serialize default changes per customer
-- and reuse a matching entry on retries, including concurrent submissions.
create or replace function public.attara_default_shipping(
  actor_profile_id uuid, saved_id uuid, recipient text, contact text,
  street text, district text, thana text
) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  chosen uuid;
begin
  perform 1 from public.profiles p where p.id = actor_profile_id
    and p.status = 'active' and p.archived_at is null and p.role in ('customer', 'admin')
    for update;
  if not found then raise exception 'Active customer required'; end if;

  if saved_id is not null then
    select a.id into chosen from public.customer_addresses a
      where a.id = saved_id and a.profile_id = actor_profile_id for update;
    if not found then raise exception 'Unknown shipping address'; end if;
  else
    if nullif(trim(recipient),'') is null or length(recipient) > 160
      or nullif(trim(contact),'') is null or length(contact) > 40
      or nullif(trim(street),'') is null or length(street) > 240
      or nullif(trim(district),'') is null or length(district) > 64
      or nullif(trim(thana),'') is null or length(thana) > 80 then
      raise exception 'Complete the delivery details';
    end if;
    select a.id into chosen from public.customer_addresses a
      where a.profile_id = actor_profile_id and a.recipient_name = recipient and a.phone = contact
        and a.address_line_1 = street and a.address_line_2 = thana
        and a.city = district and a.country_code = 'BD'
      order by a.is_default_shipping desc, a.created_at limit 1 for update;
    if chosen is null then
      insert into public.customer_addresses
        (profile_id, recipient_name, phone, address_line_1, address_line_2, city, country_code,
         is_default_shipping, created_by, updated_by)
      values (actor_profile_id, recipient, contact, street, thana, district, 'BD', false,
              actor_profile_id, actor_profile_id)
      returning id into chosen;
    end if;
  end if;

  update public.customer_addresses set is_default_shipping = false,
    updated_by = actor_profile_id, updated_at = now()
    where profile_id = actor_profile_id and is_default_shipping and id <> chosen;
  update public.customer_addresses set is_default_shipping = true,
    updated_by = actor_profile_id, updated_at = now()
    where profile_id = actor_profile_id and id = chosen and not is_default_shipping;
  return chosen;
end;
$$;

revoke all on function public.attara_default_shipping(uuid,uuid,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.attara_default_shipping(uuid,uuid,text,text,text,text,text) to service_role;
notify pgrst, 'reload schema';
