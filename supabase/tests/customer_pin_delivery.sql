-- Exercise the private mailbox and credential lifecycle with disposable accounts only.
begin;
set local request.jwt.claim.role = 'service_role';
do $test$
declare
  buyer uuid := gen_random_uuid();
  address text := buyer || '@example.test';
  box jsonb;
  credential text;
  sample text := repeat('x', 43);
begin
  if has_table_privilege('anon','public.customer_pin_delivery','SELECT')
    or has_table_privilege('authenticated','public.customer_pin_delivery','UPDATE')
    or has_table_privilege('service_role','public.customer_pin_delivery','SELECT')
    or has_function_privilege('anon','public.customer_pin_mailbox(text)','EXECUTE')
    or has_function_privilege('authenticated','public.save_customer_pin_delivery(text,text,text,boolean)','EXECUTE')
    or has_function_privilege('authenticated','public.claim_customer_pin_reminder(text,text)','EXECUTE')
    then raise exception 'Unexpected grant'; end if;

  box := public.customer_pin_mailbox(address);
  if box->>'revision' <> 'new' or public.save_customer_pin_delivery(address,'new',sample,true)
    or not public.save_customer_pin_delivery(address,'new',sample,false)
    or public.claim_customer_pin_reminder(address,'new')
    then raise exception 'Pending mail must not authorize login or reminders'; end if;
  insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data,encrypted_password)
    values(buyer,address,now(),'{"full_name":"Local PIN Test"}','fixture-version-1');
  box := public.customer_pin_mailbox(address);
  credential := box->>'revision';
  if credential is null or credential='new' or box->>'sealed' is not null or (box->>'knownPin')::boolean
    or public.save_customer_pin_delivery(address,'new',sample,true)
    then raise exception 'Different account inherited pending data'; end if;
  if not public.save_customer_pin_delivery(address,credential,sample,true)
    or public.customer_pin_mailbox(address)->>'sealed' is distinct from sample
    or not public.claim_customer_pin_reminder(address,credential)
    or public.claim_customer_pin_reminder(address,credential)
    or public.save_customer_pin_delivery(address,credential,sample,false)
    then raise exception 'PIN activation or resend cooldown failed'; end if;
  update public.customer_pin_delivery set last_sent_at=now()-interval '2 minutes',sends=5 where email=address;
  if public.claim_customer_pin_reminder(address,credential) then raise exception 'Hourly limit ignored'; end if;
  update auth.users set encrypted_password='fixture-version-2' where id=buyer;
  if public.customer_pin_mailbox(address)->>'sealed' is not null
    or public.claim_customer_pin_reminder(address,credential) or public.save_customer_pin_delivery(address,credential,sample,true)
    then raise exception 'Stale credential accepted'; end if;
  update public.profiles set role='employee' where id=buyer;
  if public.customer_pin_mailbox(address)->>'blocked' is distinct from 'true' then raise exception 'Staff access'; end if;
  update public.profiles set role='customer',status='suspended' where id=buyer;
  if public.customer_pin_mailbox(address)->>'blocked' is distinct from 'true' then raise exception 'Inactive access'; end if;
end $test$;
rollback;
