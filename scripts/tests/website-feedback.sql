-- Run after 109 in an isolated database. Seed a team member in the test fixture.
begin;
set local role service_role;
do $$
declare a uuid; ticket uuid; other uuid; bucket text:=repeat('b',64);
begin
 select user_id into strict a from public.admin_users where role::text in ('super_admin','support_lead','operations_manager') limit 1;
 assert not has_function_privilege('authenticated','public.triage_feedback(uuid,integer,uuid,text,text,uuid,uuid,text)','execute');
 assert not has_table_privilege('authenticated','public.website_feedback','SELECT');
 assert not has_function_privilege('anon','public.submit_website_feedback(text,text,text,integer,text,text)','execute');
 assert public.submit_website_feedback(bucket,'en','general',5,'Nice ride',null)='ok';
 assert public.submit_website_feedback(bucket,'en','general',5,'Nice ride',null)='ok';
 select id into strict ticket from public.website_feedback where message='Nice ride';
 assert public.submit_website_feedback(bucket,'nl','issue',null,'Test issue','test@example.org')='ok';
 select id into strict other from public.website_feedback where message='Test issue';
 assert public.triage_feedback(ticket,0,a,'reviewing','high',a,null,'Investigate');
 assert not public.triage_feedback(ticket,0,a,'new','low',null,null,'Lost update');
 assert (select count(*)=1 from public.feedback_activity where feedback_id=ticket);
 assert public.triage_feedback(other,0,a,'duplicate','low',null,ticket,null);
 assert not public.triage_feedback(ticket,1,a,'duplicate','low',null,other,null);
 assert (select responses=1 and average_rating=5 from public.feedback_trends() limit 1);
 for i in 1..2 loop perform public.submit_website_feedback(bucket,'en','other',null,'Nice ride',null);end loop;
 assert public.submit_website_feedback(bucket,'en','idea',1,'Too many',null)='limited';
 begin
 perform public.submit_website_feedback(repeat('c',64),'en','other',6,'Invalid rating',null);
 raise exception 'Invalid rating accepted';
 exception when check_violation then null;end;
 insert into public.feedback_replies(feedback_id,actor,body) values(other,a,'Reply');
 begin
 insert into public.feedback_replies(feedback_id,actor,body) values(other,a,'Duplicate');
 raise exception 'Duplicate reply accepted';
 exception when unique_violation then null;end;
end $$;
reset role;
do $$
begin
 assert not has_function_privilege('service_role','public.expire_website_feedback()','execute');
 update public.feedback_limits set reset_at=now();
 assert public.submit_website_feedback(repeat('b',64),'en','general',5,'Nice ride',null)='ok';
 assert (select hits=1 from public.feedback_limits where bucket=repeat('b',64));
 update public.website_feedback set created_at=now()-interval '12 months' where message='Nice ride';
 insert into public.website_feedback(locale,category,message,status,created_at)
 values('en','idea','expired','spam',now()-interval '30 days'),('nl','issue','keep','spam',now()-interval '29 days');
 perform public.expire_website_feedback();
 assert (select count(*)=2 from public.website_feedback);
 assert exists(select from public.website_feedback where message='keep');
 assert exists(select from public.website_feedback where message='Test issue' and status='resolved' and duplicate_of is null);
 assert (select count(*)=1 from public.feedback_activity);
 assert (select count(*)=1 from public.feedback_replies);
 update public.website_feedback set created_at=now()-interval '13 months';
 update public.feedback_limits set reset_at=now();
 perform public.expire_website_feedback();
 assert not exists(select from public.feedback_replies);
 assert not exists(select from public.feedback_activity);
 assert not exists(select from public.feedback_limits);
end $$;
rollback;
