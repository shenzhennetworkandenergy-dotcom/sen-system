-- Keep the existing authorization, locking, totals and grants on this exact overload.
do $migration$
declare
  definition text := replace(pg_catalog.pg_get_functiondef(
    'public.update_draft_quotation(uuid,uuid,timestamptz,text,text,text,date,date,text,text,text,text,text,numeric,numeric,jsonb)'::regprocedure
  ), chr(13), '');
  old_guard constant text := $guard$or jsonb_array_length(requested_items)>50
  then
    raise exception 'A Draft quotation must contain 1 to 50 items';$guard$;
  new_guard constant text := $guard$or jsonb_array_length(requested_items)>100
  then
    raise exception 'A Draft quotation must contain 1 to 100 items';$guard$;
begin
  if position(new_guard in definition) > 0 then
    return;
  end if;
  if position(old_guard in definition) = 0 then
    raise exception 'Unexpected item limit in public.update_draft_quotation';
  end if;
  execute replace(definition, old_guard, new_guard);
end $migration$;
