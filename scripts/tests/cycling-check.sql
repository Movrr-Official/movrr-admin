do $$
declare u uuid:=gen_random_uuid();r uuid:=gen_random_uuid();ch uuid;other uuid:=gen_random_uuid();
begin
 insert into rider values(r,u,'active');
 insert into user_preferences values(u,'nl',true,true,true,false,null,null,null);
 insert into admin_users values(u,'super_admin');
 begin perform challenge_admin(other,'list',null,null,null);raise exception 'unauthorized';exception when insufficient_privilege then null;end;
 begin perform rider_challenges(other,r);raise exception 'cross account';exception when insufficient_privilege then null;end;
 assert jsonb_array_length(challenge_admin(u,'forecast',null,null,'{"points":5}'))=1;
 ch:=(challenge_admin(u,'create',null,null,jsonb_build_object('start',now()+interval '1 hour','end',now()+interval '7 days','kind','distance','art','city','goal',3000,'en','City','nl','Stad','rules','Ride','regels','Fiets','capacity',1,'points',10,'budget',10,'optIn',false))->>'id')::uuid;
 assert rider_challenges(u,r)='[]'::jsonb;
 update cycling.control set rollout='internal',awards=true;
 perform challenge_admin(u,'publish',ch,1,null);
 update cycling.events set starts=now()-interval '2 days';
 insert into ride_session select gen_random_uuid(),r,'completed','{"status":"verified","evidenceSource":"backend_v3"}','{"completion_protocol":3}',now()-interval '1 hour' from generate_series(1,3);
 insert into ride_reward_settlement select id,r,'settled','ok',now() from ride_session;
 update ride_reward_settlement set status='manual_review' where ride_session_id=(select id from ride_session limit 1);
 insert into ride_reward_execution_receipt select id from ride_session;
 insert into ride_completion_manifest select id,now(),'{"distanceM":1000}' from ride_session;
 assert cycling.evaluate()=0;
 insert into cycling.testers values(r);
 perform challenge_admin(u,'pause',ch,2,null);assert cycling.evaluate()=0;
 perform challenge_admin(u,'resume',ch,3,null);
 perform cycling.evaluate();
 if exists(select from cycling.failures) then raise exception 'failure %',(select code from cycling.failures limit 1);end if;
 assert (rider_challenges(u,r)->0->>'progress')::int=2000;
 assert not exists(select from reward_transactions);
 update ride_reward_settlement set status='settled';
 perform cycling.evaluate();
 if exists(select from cycling.failures) then raise exception 'award %',(select code from cycling.failures limit 1);end if;
 assert cycling.evaluate()=0;
 assert (select count(*)=1 from rider_badge_award);
 assert (select count(*)=1 from notifications);
 assert (select sum(points_earned)=10 from reward_transactions);
 perform cycling.reverse_award(ch,r,'Review correction',u);
 assert (select sum(points_earned)=0 from reward_transactions);
 assert cycling.evaluate()=0;
 assert (challenge_admin(u,'list',null,null,null)->'events'->0->>'reversed')::int=1;
end $$;
do $$
declare u uuid; r uuid; ch uuid; second_id uuid:=gen_random_uuid(); second_user uuid:=gen_random_uuid(); evt uuid;
begin
 select user_id,id into u,r from rider limit 1;
 insert into rider values(second_id,second_user,'active');
 insert into cycling.testers values(second_id);
 insert into cycling.events(spec,state,starts,ends)
 select spec||'{"goal":1,"points":0,"kind":"rides","optIn":true}',state,starts,ends from cycling.events limit 1 returning id into ch;
 perform rider_challenges(u,r,ch);
 perform rider_challenges(u,r,ch);
 begin perform rider_challenges(second_user,second_id,ch);raise exception 'oversubscribed';
 exception when raise_exception then if sqlerrm<>'Full' then raise;end if;end;
 assert cycling.evaluate()=0;
 assert (select count(*)=1 from cycling.entries where event=ch);
 insert into cycling.events(spec,state,starts,ends)
 select spec||'{"goal":2,"points":0,"kind":"days","art":"days","optIn":false}',state,starts,ends from cycling.events where id=ch returning id into evt;
 assert cycling.evaluate()=3;
 assert (select progress=1 and finished is null from cycling.entries where event=evt);
 update cycling.control set awards=false;
 insert into cycling.events(spec,state,starts,ends)
 select spec||'{"goal":1,"points":10,"kind":"rides","optIn":false}',state,starts,ends from cycling.events where id=ch;
 assert cycling.evaluate()=0;
 assert not exists(select from cycling.failures);
 update cycling.control set rollout='off';
 assert rider_challenges(u,r)='[]'::jsonb;
 assert has_function_privilege('service_role','public.rider_challenges(uuid,uuid,uuid,uuid)','execute');
 assert not has_function_privilege('authenticated','public.rider_challenges(uuid,uuid,uuid,uuid)','execute');
 assert not has_schema_privilege('authenticated','cycling','usage');
end $$;
