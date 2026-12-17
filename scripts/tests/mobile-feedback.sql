-- Run only in a rollback transaction immediately after the migration.
do $$
declare
  uid uuid;
  rid uuid;
  staff uuid;
  request uuid := gen_random_uuid();
  ticket uuid;
  result text;
  badge uuid;
begin
  select r.user_id,r.id into strict uid,rid from public.rider r
    join auth.users u on u.id=r.user_id where r.status='active' and u.email_confirmed_at is not null
    and public.account_identity_active(r.user_id) limit 1;
  select user_id into strict staff from public.admin_users where public.ops_employee_capabilities(role::text) ? 'feedback.manage' limit 1;
  select id into strict badge from public.rider_badge_definition where code='feedback_hero';
  if has_function_privilege('authenticated','public.submit_mobile_feedback(uuid,uuid,uuid,text,text,text,integer,text,boolean,jsonb,text)','execute')
     or has_table_privilege('anon','public.mobile_feedback','select')
     or has_column_privilege('service_role','public.mobile_feedback','rider_id','select')
    then raise exception 'Unexpected permissions'; end if;
  if public.submit_mobile_feedback(gen_random_uuid(),rid,request,'account','nl','idea',4,'Rollback sample',false,null,null)<>'denied'
    then raise exception 'Ownership check failed'; end if;
  for i in 1..2 loop
    result := public.submit_mobile_feedback(uid,rid,request,'account','nl','idea',4,'Rollback sample',false,null,null);
    if result<>'ok' then raise exception 'Unexpected response %',result; end if;
  end loop;
  select m.feedback_id into strict ticket from public.mobile_feedback m join public.website_feedback w on w.id=m.feedback_id
    where m.request_id=request and w.email is null and w.origin='account' and m.screenshot is null and m.diagnostics is null;
  if public.submit_mobile_feedback(uid,rid,gen_random_uuid(),'account','nl','idea',4,'Rollback sample',false,null,null)<>'duplicate'
    then raise exception 'Duplicate not suppressed'; end if;
  if not public.triage_feedback(ticket,0,staff,'spam','normal',null,null,null)
    or exists(select from public.rider_badge_award where badge_definition_id=badge) then raise exception 'Spam award'; end if;
  if not public.triage_feedback(ticket,1,staff,'planned','normal',null,null,null)
    or not public.triage_feedback(ticket,2,staff,'resolved','normal',null,null,null)
    then raise exception 'Triage failed'; end if;
  if (select count(*) from public.rider_badge_award where rider_id=rid and badge_definition_id=badge)<>1 then raise exception 'Expected one award'; end if;
  for i in 1..4 loop
    result := public.submit_mobile_feedback(uid,rid,gen_random_uuid(),'ride_summary','en','issue',null,'Test message '||i,true,null,null);
    if result<>(case when i=4 then 'limited' else 'ok' end) then raise exception 'Limit mismatch'; end if;
  end loop;
  delete from public.website_feedback where id=ticket;
  if exists(select from public.mobile_feedback where feedback_id=ticket) then raise exception 'Retention failed'; end if;
  -- Also discard all fixture writes if this block is run independently.
  raise exception using errcode = 'ZX110', message = 'Discard mobile feedback fixture';
exception when sqlstate 'ZX110' then
  if sqlerrm <> 'Discard mobile feedback fixture' then raise; end if;
end $$;
