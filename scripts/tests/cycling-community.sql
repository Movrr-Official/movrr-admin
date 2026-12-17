-- Group verification uses an explicit prospective link and trusted ride evidence.
do $$
declare u uuid:=gen_random_uuid();r uuid:=gen_random_uuid();g uuid:=gen_random_uuid();
 ch uuid; ride uuid:=gen_random_uuid(); t timestamptz:=now()-interval '10 minutes'; payload jsonb;
begin
 update cycling.events set state='archived';
 update cycling.control set rollout='internal',community=true,awards=true;
 insert into rider values(r,u,'active');
 insert into cycling.testers values(r);
 insert into community_ride values(g,'active','Ride together',t,10,52,4,'approved');
 insert into cycling.events(spec,state,starts,ends) values('{"en":"Together","nl":"Samen","rules":"Group","regels":"Groep","kind":"community","art":"together","goal":1,"points":10,"budget":10,"optIn":true,"capacity":1}','published',t-interval '1 day',now()+interval '1 hour') returning id into ch;
 begin perform rider_challenges(u,r,ch,g);raise exception 'foreign ride accepted';exception when insufficient_privilege then null;end;
 assert not exists(select from cycling.entries where event=ch);
 insert into community_ride_participant values(g,r,'joined',t-interval '2 hours');
 payload:=rider_challenges(u,r,ch,g);
 assert (payload->0->'groups'->0->>'linked')::boolean;
 assert not (payload->0->'groups'->0 ? 'lat');
 perform rider_challenges(u,r,ch,g);
 assert (select count(*)=1 from cycling.group_links where rider=r);
 insert into ride_session values(ride,r,'completed','{"status":"verified","evidenceSource":"backend_v3"}','{"completion_protocol":3}',t);
 insert into ride_reward_settlement values(ride,r,'settled','ok',now());
 insert into ride_reward_execution_receipt values(ride);
 insert into ride_completion_manifest values(ride,now(),'{"distanceM":8000}');
 insert into ride_gps_point values(ride,52,4,10,t,1,'accepted');
 update community_ride set status='completed' where id=g;
 update cycling.entries set joined=t-interval '1 hour' where event=ch;
 assert cycling.evaluate()=0; -- link made after starting
 update cycling.group_links set linked_at=t-interval '1 hour' where rider=r;
 update community_ride set status='active' where id=g;
 assert cycling.evaluate()=0;
 update community_ride set status='completed' where id=g;
 update community_ride_participant set status='removed' where rider_id=r;
 assert cycling.evaluate()=0;
 update community_ride_participant set status='joined' where rider_id=r;
 update ride_gps_point set lat=53;
 assert cycling.evaluate()=0;
 update ride_gps_point set lat=52,filter_status='accuracy_gate';
 assert cycling.evaluate()=0;
 update ride_gps_point set filter_status='accepted';
 update ride_completion_manifest set server_metrics='{"distanceM":7999}' where session_id=ride;
 assert cycling.evaluate()=0;
 update ride_completion_manifest set server_metrics='{"distanceM":8000}' where session_id=ride;
 assert cycling.evaluate()=1;
 assert cycling.evaluate()=0;
 assert (select count(*)=1 from cycling.group_evidence where session_id=ride and group_id=g and rider=r);
 assert (select count(*)=1 from reward_transactions where rider_id=r and points_earned=10);
 assert not exists(select from cycling.failures);
end $$;
