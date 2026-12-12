begin;

-- The server action verifies the Employee portal session before calling this RPC.
-- An active Admin account can submit a review for its own linked HR record.
do $$
declare
  definition text := pg_get_functiondef('public.hr_request_late_review(uuid,date,text)'::regprocedure);
  old_guard constant text := $guard$and profile.role='employee'$guard$;
  new_guard constant text := $guard$and profile.role in ('employee', 'admin')$guard$;
begin
  if strpos(definition, old_guard) > 0 then
    execute replace(definition, old_guard, new_guard);
  elsif strpos(definition, new_guard) = 0 then
    raise exception 'Review the installed late-review account role guard';
  end if;
end $$;

revoke execute on function public.hr_request_late_review(uuid,date,text) from public, anon, authenticated;
grant execute on function public.hr_request_late_review(uuid,date,text) to service_role;

notify pgrst, 'reload schema';
commit;
