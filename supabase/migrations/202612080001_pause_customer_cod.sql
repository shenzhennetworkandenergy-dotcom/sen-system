begin;

update public.payment_gateways
set enabled=false, updated_at=now()
where adapter='manual' and enabled;

-- Retain the existing COD order logic and honor the administrator's gateway setting
-- in both the current and legacy checkout functions.
do $migration$
declare
  target regprocedure;
  definition text;
  anchor constant text := 'raise exception ''Active customer account required'';[[:space:]]+end if;';
  guard constant text := $guard$  if not exists (
    select 1 from public.payment_gateways
    where code='cash_on_delivery' and adapter='manual' and enabled
    for share
  ) then
    raise exception 'Cash on delivery payment is temporarily unavailable';
  end if;
$guard$;
begin
  foreach target in array array[
    'public.customer_checkout_cart(uuid,uuid,text)'::regprocedure,
    'public.customer_checkout_cart_cod(uuid,uuid,text,text,text)'::regprocedure
  ] loop
    definition := pg_catalog.pg_get_functiondef(target);
    if position(guard in definition)>0 then continue; end if;
    if regexp_count(definition,anchor)<>1 then
      raise exception 'Expected one customer check in %', target;
    end if;
    execute regexp_replace(definition,anchor,E'\\&\n' || guard);
  end loop;
end
$migration$;

commit;
