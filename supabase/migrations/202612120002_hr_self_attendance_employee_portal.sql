begin;

-- The service-only RPC is called after the server action verifies an Employee
-- portal session. A linked staff account can retain its primary Admin role.
do $$
declare
  definition text := pg_get_functiondef('public.hr_record_self_attendance(uuid,text,text)'::regprocedure);
  old_guard constant text := $guard$and profile.role = 'employee'$guard$;
  new_guard constant text := $guard$and profile.role in ('employee', 'admin')$guard$;
begin
  if strpos(definition, old_guard) = 0 then
    if strpos(definition, new_guard) > 0 then
      return;
    end if;
    raise exception 'Review the installed self-attendance account role guard';
  end if;
  execute replace(definition, old_guard, new_guard);
end $$;

notify pgrst, 'reload schema';
commit;
