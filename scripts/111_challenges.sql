-- Challenge accounting is separate from ride settlement and shop release controls.
begin;
create schema cycling;
revoke all on schema cycling from public, anon, authenticated, service_role;
create table cycling.control(
 singleton boolean primary key default true check(singleton),
 rollout text not null default 'off' check(rollout in ('off','internal','public')),
 awards boolean not null default false,
 founding boolean not null default false,
 community boolean not null default false
);
insert into cycling.control default values;
create table cycling.testers(rider_id uuid primary key references public.rider on delete cascade);
-- Populate only from an approved, deduplicated historical signup snapshot.
create table cycling.founders(rider_id uuid primary key references public.rider on delete cascade,
 signup_id text unique not null, cutoff timestamptz not null);
create table cycling.group_evidence(session_id uuid primary key references public.ride_session on delete cascade,
 group_id uuid not null, rider uuid not null references public.rider on delete cascade, unique(rider,group_id));
create table cycling.events(
 id uuid primary key default gen_random_uuid(),
 spec jsonb not null,
 kind text generated always as (spec->>'kind') stored,
 starts timestamptz not null, ends timestamptz not null,
 state text not null default 'draft' check(state in ('draft','published','paused','cancelled','archived')),
 revision int not null default 1,
 check(ends>starts and ends<=starts+interval '366 days'),
 check(kind in ('rides','distance','days','weekend','community','founder') and kind is not null),
 check((spec->>'goal')::int between 1 and 10000000 and (spec->>'points')::int between 0 and 10000
 and (spec->>'capacity')::int between 1 and 1000000
 and (spec->>'capacity')::bigint*(spec->>'points')::int <= (spec->>'budget')::bigint),
 check(spec ?& array['en','nl','goal','points','capacity','budget','optIn','art','rules','regels']),
 check(kind <> 'community' or (spec->>'optIn')::boolean),
 check(kind <> 'founder' or (not (spec->>'optIn')::boolean and (spec->>'goal')::int=1))
);
create unique index single_founder on cycling.events(kind) where kind='founder' and state in ('published','paused','archived');
create table cycling.entries(
 event uuid references cycling.events, rider uuid references public.rider on delete cascade,
 joined timestamptz not null default now(), progress bigint not null default 0,
 finished timestamptz, final_session uuid, ledger uuid unique, reversal uuid unique,
 primary key(event,rider)
);
create table cycling.evidence(
 event uuid,rider uuid,session_id uuid,day date not null,units int not null check(units>0),
 primary key(event,session_id),foreign key(event,rider) references cycling.entries on delete cascade
);
create index evidence_day on cycling.evidence(event,rider,day);
create table cycling.audit(id bigint generated always as identity primary key,
 actor uuid, event uuid, action text, details jsonb, at timestamptz default now());
create table cycling.failures(event uuid,session_id uuid,attempts int default 1,code text,
 retry_at timestamptz default now()+interval '1 minute',primary key(event,session_id));
create unique index challenge_once on public.reward_transactions(rider_id,(metadata->>'challenge_id'),bonus_type)
 where bonus_type in ('cycling_challenge','challenge_reversal');
create index audit_by_actor on cycling.audit(actor,id desc) where action='forecast';
create index cycling_member_history on cycling.entries(rider,event);
create index cycling_current on cycling.events(ends,starts) where state='published';
create function cycling.allowed(r uuid,k text) returns boolean language sql stable set search_path='' as $$
 select (rollout='public' or (rollout='internal' and exists(select from cycling.testers where rider_id=r)))
 and (k<>'founder' or (founding and exists(select from cycling.founders where rider_id=r)))
 and (k<>'community' or community) from cycling.control
$$;
create function public.challenge_admin(actor uuid, cmd text, target uuid, rev int, payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare e cycling.events; result jsonb;
begin
 if not exists(select from public.admin_users a where a.user_id=actor and public.ops_employee_capabilities(a.role::text) ? 'rewards.manage')
 then raise insufficient_privilege; end if;
 if cmd in ('forecast','history') then
 if cmd='forecast' then
 insert into cycling.audit(actor,action,details) values(actor,'forecast',payload);
 end if;
 return (select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc),'[]') from
 (select id,at,details from cycling.audit where action='forecast' and cycling.audit.actor=challenge_admin.actor order by id desc limit 20) x);
 end if;
 if cmd='list' then
 select jsonb_build_object('control',(select to_jsonb(c) from cycling.control c),
 'failures',(select count(*) from cycling.failures),
 'events',coalesce(jsonb_agg(to_jsonb(x) order by x.starts desc),'[]')) into result
 from (select d.*,count(p.rider) participants,count(p.finished) completions,count(p.ledger) paid,
 count(p.reversal) reversed from cycling.events d left join cycling.entries p on p.event=d.id group by d.id) x;
 return result;
 end if;
 if cmd='create' then
 insert into cycling.events(spec,starts,ends) values(payload,(payload->>'start')::timestamptz,(payload->>'end')::timestamptz) returning * into e;
 else
 select * into strict e from cycling.events where id=target and revision=rev for update;
 if cmd='edit' and e.state='draft' then
 update cycling.events set spec=payload,starts=(payload->>'start')::timestamptz,ends=(payload->>'end')::timestamptz where id=target;
 elsif (cmd='publish' and e.state='draft' and e.starts>=now()
 and exists(select from cycling.control where rollout<>'off' and (awards or (e.spec->>'points')::int=0)
 and (e.kind<>'founder' or founding) and (e.kind<>'community' or community)))
 or (cmd='pause' and e.state='published') or (cmd='resume' and e.state='paused')
 or (cmd='cancel' and e.state in ('draft','paused','published'))
 or (cmd='archive' and (e.state='cancelled' or (e.state='published' and e.ends+interval '7 days'<now() and not exists(select from cycling.failures where event=target)))) then
 update cycling.events set state=case cmd when 'pause' then 'paused' when 'cancel' then 'cancelled'
 when 'archive' then 'archived' else 'published' end where id=target;
 else raise exception 'Invalid transition or disabled feature';end if;
 update cycling.events set revision=revision+1 where id=target returning * into e;
 end if;
 insert into cycling.audit(actor,event,action,details) values(actor,e.id,cmd,to_jsonb(e));
 return to_jsonb(e);
end $$;

-- Account-specific commitment before departure. No coordinates leave the server.
create table cycling.group_links(
 event uuid not null references cycling.events,
 rider uuid references public.rider on delete cascade,
 group_id uuid references public.community_ride on delete cascade,
 linked_at timestamptz not null default clock_timestamp(),
 scheduled timestamptz not null, km numeric not null, lat double precision not null, lon double precision not null,
 primary key(event,rider,group_id)
);
create function cycling.options_for(challenge uuid,member uuid,window_start timestamptz,window_end timestamptz)
returns table(id uuid,title text,scheduled timestamptz,km numeric,lat double precision,lon double precision,linked boolean)
language sql stable set search_path='' as $$
 select c.id,c.title::text,c.scheduled_at,c.distance_km::numeric,c.meeting_point_lat::float8,c.meeting_point_lng::float8,
 l.group_id is not null
 from public.community_ride_participant p join public.community_ride c on c.id=p.community_ride_id
 left join cycling.group_links l on l.event=challenge and l.rider=member and l.group_id=c.id and l.scheduled=c.scheduled_at
 and l.km=c.distance_km and l.lat=c.meeting_point_lat and l.lon=c.meeting_point_lng and p.joined_at<=l.linked_at
 where p.rider_id=member and p.status='joined' and not exists(select from cycling.group_evidence g where g.rider=member and g.group_id=c.id) and c.moderation_state='approved'
 and c.status in ('upcoming','active','completed')
 and c.scheduled_at>=window_start and c.scheduled_at<window_end
 and ((c.status in ('upcoming','active') and c.scheduled_at+interval '30 minutes'>now()) or l.group_id is not null)
 and c.distance_km between 1 and 500 and c.meeting_point_lat between -90 and 90 and c.meeting_point_lng between -180 and 180
 order by c.scheduled_at,c.id
$$;

-- Match only a preselected event, an unchanged membership and a server-verified ride.
-- The caller also requires the completion manifest, receipt and successful settlement.
create function cycling.match_group(challenge uuid,member uuid,session uuid,started timestamptz,ended timestamptz,
 metres numeric,window_start timestamptz,window_end timestamptz)
returns uuid language sql stable set search_path='' as $$
 select l.group_id
 from cycling.group_links l
 join public.community_ride c on c.id=l.group_id
 join public.community_ride_participant cp on cp.community_ride_id=c.id and cp.rider_id=l.rider
 where l.event=challenge and l.rider=member and cp.status='joined' and cp.joined_at<=l.linked_at and l.linked_at<=started
 and c.status='completed' and c.moderation_state='approved'
 and c.scheduled_at=l.scheduled and c.distance_km=l.km and c.meeting_point_lat=l.lat and c.meeting_point_lng=l.lon
 and l.scheduled>=window_start and l.scheduled<window_end
 and started between l.scheduled-interval '15 minutes' and l.scheduled+interval '30 minutes'
 and ended>l.scheduled and ended<=started+interval '24 hours' and metres>=800*l.km
 and not exists(select from cycling.group_evidence g where g.session_id=session or (g.rider=member and g.group_id=l.group_id))
 and exists(
  select from public.ride_gps_point pt where pt.session_id=session and pt.filter_status='accepted'
  and pt.accuracy_m between 0 and 50 and pt.evidence_sequence is not null
  and pt.recorded_at between started and least(ended,started+interval '10 minutes')
  and pt.lat between -90 and 90 and pt.lon between -180 and 180
  -- Haversine distance <= 150 metres.
  and power(sin(radians(pt.lat-l.lat)/2),2)+cos(radians(l.lat))*cos(radians(pt.lat))*power(sin(radians(pt.lon-l.lon)/2),2)
     <= power(sin(150.0/12742000),2))
 order by abs(extract(epoch from started-l.scheduled)),l.group_id limit 1
$$;
create function public.rider_challenges(owner_id uuid,member uuid,enroll uuid default null,selected_group uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare e cycling.events; result jsonb;
begin
 if not exists(select from public.rider where id=member and user_id=owner_id and status='active' and public.account_identity_active(owner_id))
 then raise insufficient_privilege;end if;
 if selected_group is not null and enroll is null then raise insufficient_privilege;end if;
 if enroll is not null then
 select * into strict e from cycling.events where id=enroll and state='published' and now()>=starts and now()<ends
 and (spec->>'optIn')::boolean and cycling.allowed(member,kind) for update;
 if clock_timestamp()>=e.ends then raise exception 'Expired';end if;
 if e.kind='community' then
 if selected_group is null or exists(select from cycling.entries where rider=member and event=enroll and finished is not null) then raise insufficient_privilege;end if;
 perform 1 from public.community_ride where id=selected_group and status in ('upcoming','active') and scheduled_at+interval '30 minutes'>clock_timestamp() for share;
 if not found then raise exception 'Ride unavailable'; end if;
 insert into cycling.group_links(event,rider,group_id,scheduled,km,lat,lon)
 select e.id,member,x.id,x.scheduled,x.km,x.lat,x.lon from cycling.options_for(e.id,member,e.starts,e.ends) x where x.id=selected_group and not x.linked
 on conflict(event,rider,group_id) do update set scheduled=excluded.scheduled,km=excluded.km,lat=excluded.lat,lon=excluded.lon,linked_at=excluded.linked_at;
 if not exists(select from cycling.options_for(e.id,member,e.starts,e.ends) x where x.id=selected_group and x.linked) then raise insufficient_privilege;end if;
 elsif selected_group is not null then raise insufficient_privilege;
 end if;
 if not exists(select from cycling.entries where rider=member and event=enroll) then
 if (select count(*) from cycling.entries where event=enroll)>=(e.spec->>'capacity')::int then raise exception 'Full';end if;
 insert into cycling.entries(event,rider,joined) values(enroll,member,clock_timestamp());
 end if;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'kind',d.kind,'en',d.spec->>'en','nl',d.spec->>'nl',
 'rules',d.spec->>'rules','regels',d.spec->>'regels','art',d.spec->>'art','start',d.starts,'end',d.ends,
 'goal',(d.spec->>'goal')::int,'points',(d.spec->>'points')::int,'optIn',(d.spec->>'optIn')::boolean,
 'joined',p.rider is not null,'progress',coalesce(p.progress,0),'finished',p.finished is not null,
 'paid',p.ledger is not null and p.reversal is null,'session',p.final_session,'state',d.state,
 'groups',case when d.kind='community' and d.state='published' and p.finished is null then
 coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'title',x.title,'scheduled',x.scheduled,'km',x.km,'linked',x.linked) order by x.scheduled)
 from cycling.options_for(d.id,member,d.starts,d.ends) x),'[]'::jsonb) else '[]'::jsonb end,
 'full',(select count(*) from cycling.entries a where a.event=d.id)>=(d.spec->>'capacity')::int)
 order by p.finished nulls first,d.ends),'[]') into result
 from cycling.events d left join cycling.entries p on p.event=d.id and p.rider=member
 where cycling.allowed(member,d.kind) and d.starts<=now() and
 ((d.state='published' and d.ends>now()) or (p.rider is not null and d.ends>now()-interval '90 days'));
 return result;
end $$;
revoke all on function public.challenge_admin(uuid,text,uuid,int,jsonb), public.rider_challenges(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.challenge_admin(uuid,text,uuid,int,jsonb),public.rider_challenges(uuid,uuid,uuid,uuid) to service_role;

-- Private, bounded settlement reconciliation. No trigger in the ride write path.
-- Exclude riders without a reserved place when the event fills.
create function cycling.evaluate() returns int language plpgsql set search_path='' as $$
declare e cycling.events; s record; n int:=0; units int; total bigint; amount int; tx uuid;
begin
 if not pg_try_advisory_xact_lock(75118012) or not exists(select from cycling.control where rollout<>'off') then return 0;end if;
 for e in select * from cycling.events where state='published' and starts<=now() and ends>now()-interval '7 days'
 and exists(select from cycling.control where awards or (spec->>'points')::int=0)
 order by ends for update skip locked loop
 amount:=(e.spec->>'points')::int;
 for s in
 select r.id,r.rider_id,(r.started_at at time zone 'Europe/Amsterdam')::date as local_day,
 m.server_metrics->>'distanceM' as metres, u.user_id, grp.match_id
 from public.ride_reward_settlement a
 join public.ride_session r on r.id=a.ride_session_id and r.rider_id=a.rider_id
 join public.ride_completion_manifest m on m.session_id=r.id
 join public.ride_reward_execution_receipt b on b.session_id=r.id
 join public.rider u on u.id=r.rider_id and u.status='active'
 left join cycling.entries p on p.event=e.id and p.rider=r.rider_id
 left join lateral (select cycling.match_group(e.id,r.rider_id,r.id,r.started_at,m.ended_at,
 case when m.server_metrics->>'distanceM' ~ '^[0-9]+([.][0-9]+)?$' then (m.server_metrics->>'distanceM')::numeric end,e.starts,e.ends) match_id
 where e.kind='community' offset 0) grp on true
 where a.status='settled' and a.award_status='ok' and r.status='completed'
 and r.verification_result->>'status'='verified' and r.verification_result->>'evidenceSource'='backend_v3'
 and r.metadata->>'completion_protocol'='3' and public.account_identity_active(u.user_id)
 and cycling.allowed(r.rider_id,e.kind) and p.finished is null
 and (e.kind='founder' or a.settled_at>=e.starts)
 and (p.rider is not null or (select count(*) from cycling.entries where event=e.id)<(e.spec->>'capacity')::int)
 and (not (e.spec->>'optIn')::boolean or r.started_at>=p.joined)
 and r.started_at<=m.ended_at and a.settled_at is not null
 and (r.started_at>=e.starts or e.kind='founder') and r.started_at<e.ends
 and m.ended_at>=r.started_at and m.ended_at<=e.ends and m.ended_at<=now()
 and (e.kind<>'weekend' or extract(isodow from r.started_at at time zone 'Europe/Amsterdam')>=6)
 and (e.kind<>'community' or grp.match_id is not null)
 and not exists(select from cycling.evidence where event=e.id and session_id=r.id)
 and not exists(select from cycling.failures where event=e.id and session_id=r.id and retry_at>now())
 order by a.settled_at,r.id limit 100 loop
 begin
 if exists(select from cycling.entries where event=e.id and rider=s.rider_id and finished is not null) then continue;end if;
 if not exists(select from cycling.entries where event=e.id and rider=s.rider_id) then
 if (select count(*) from cycling.entries where event=e.id)>=(e.spec->>'capacity')::int then continue;end if;
 insert into cycling.entries(event,rider,joined) values(e.id,s.rider_id,e.starts);
 end if;
 if e.kind='community' then
 insert into cycling.group_evidence(session_id,rider,group_id) values(s.id,s.rider_id,s.match_id) on conflict do nothing;
 if not found then continue;end if;
 end if;
 units:=case when e.kind='distance' then floor(s.metres::numeric)::int else 1 end;
 insert into cycling.evidence values(e.id,s.rider_id,s.id,s.local_day,units);
 select case when e.kind='days' then count(distinct day) else sum(x.units) end into total
 from cycling.evidence x where event=e.id and rider=s.rider_id;
 update cycling.entries set progress=total where event=e.id and rider=s.rider_id;
 if total>=(e.spec->>'goal')::int then
 tx:=null;
 if amount>0 then
 insert into public.reward_transactions(rider_id,points_earned,source,bonus_type,metadata)
 values(s.rider_id,amount,'bonus','cycling_challenge',jsonb_build_object('challenge_id',e.id,'rewardTitle',e.spec->>'en','rewardTitleNl',e.spec->>'nl')) returning id into tx;
 end if;
 update cycling.entries set finished=now(),final_session=s.id,ledger=tx where event=e.id and rider=s.rider_id;
 insert into public.rider_badge_award(rider_id,badge_definition_id,source,metadata)
 select s.rider_id,id,'system_rule',jsonb_build_object('challenge_id',e.id)
 from public.rider_badge_definition where code='cycling_'||(e.spec->>'art') and is_active
 on conflict(rider_id,badge_definition_id) do nothing;
 insert into cycling.audit(event,action,details) values(e.id,'finish',jsonb_build_object('ledger',tx,'session',s.id));
 end if;
 delete from cycling.failures where event=e.id and session_id=s.id;
 n:=n+1;
 exception when others then
 insert into cycling.failures(event,session_id,code) values(e.id,s.id,sqlstate)
 on conflict(event,session_id) do update set attempts=cycling.failures.attempts+1,code=excluded.code,
 retry_at=now()+least(60,cycling.failures.attempts*5)*interval '1 minute';
 end;
 end loop;
 end loop;
 return n;
end $$;

-- Distinct challenge artwork. Repeating an edition preserves the first award.
insert into public.rider_badge_definition(code,name,short_label,description,category,is_active,is_hero_eligible)
select 'cycling_'||k,t,t,'Completed a verified MOVRR cycling challenge.','trophy',true,false from
(values ('moves','First Moves'),('city','City Explorer'),('days','Keep Moving'),('weekend','Weekend Rider'),
('century','The Century'),('together','Together We Ride'),('founder','Founding Rider')) as v(k,t);

-- Corrections require a separate operations decision and retain the original ledger.
create function cycling.reverse_award(ch uuid,person uuid,reason text,operator_id uuid) returns void language plpgsql set search_path='' as $$
declare p cycling.entries; reversal_id uuid;
begin
 if coalesce(length(trim(reason)),0)<12 or not exists(select from public.admin_users a where a.user_id=operator_id and public.ops_employee_capabilities(a.role::text) ? 'rewards.manage') then raise insufficient_privilege;end if;
 select * into strict p from cycling.entries where event=ch and rider=person and ledger is not null and reversal is null for update;
 insert into public.reward_transactions(rider_id,points_earned,source,bonus_type,metadata)
 select person,-points_earned,'adjustment','challenge_reversal',jsonb_build_object('challenge_id',ch,'original',p.ledger)
 from public.reward_transactions where id=p.ledger and rider_id=person and bonus_type='cycling_challenge'
 returning id into strict reversal_id;
 update cycling.entries set reversal=reversal_id where event=ch and rider=person;
 insert into cycling.audit(actor,event,action,details) values(operator_id,ch,'reverse',jsonb_build_object('reason',reason,'ledger',reversal_id));
end $$;
revoke all on all functions in schema cycling from public,anon,authenticated,service_role;
revoke all on all tables in schema cycling from public,anon,authenticated,service_role;
-- Historical membership is explicit and independent of current email marketing consent.
create function cycling.freeze_founders(launch timestamptz) returns int language plpgsql set search_path='' as $$
declare n int;
begin
 if launch is null or launch>now() or exists(select from cycling.founders) or exists(select from cycling.control where founding)
 then raise exception 'Missing launch cutoff or cohort already frozen';end if;
 insert into cycling.founders(rider_id,signup_id,cutoff)
 select distinct on (r.id) r.id,w.id::text,launch from public.waitlist w
 join auth.users u on lower(trim(w.email))=lower(u.email) and u.email_confirmed_at is not null and u.deleted_at is null
 join public.rider r on r.user_id=u.id and r.status='active'
 where w.audience='rider' and w.converted_to_user and w.created_at<launch and public.account_identity_active(u.id)
 order by r.id,w.created_at,w.id;
 get diagnostics n=row_count;
 return n;
end $$;
revoke all on function cycling.freeze_founders(timestamptz) from public,anon,authenticated,service_role;

-- Extend the current notification trigger in place. Refuse an incompatible definition.
do $patch$
declare body text:=pg_get_functiondef('public.notify_reward_transaction()'::regprocedure);
 needle text:='IF NEW.source = ''bonus'' THEN';
begin
 if array_length(string_to_array(body,needle),1)<>2 then raise exception 'Review notification trigger';end if;
 execute replace(body,needle,$branch$
 IF NEW.source='bonus' and NEW.bonus_type='cycling_challenge' THEN
   select case when language like 'nl%' then 'Uitdaging voltooid' else 'Challenge complete' end,
   case when language like 'nl%' then NEW.metadata->>'rewardTitleNl' else NEW.metadata->>'rewardTitle' end
   into v_title,v_message from public.user_preferences
   where user_id=v_user_id and notifications and notify_reward_milestones and notify_earnings_updates
   and (not quiet_hours_enabled or case when quiet_hours_start<quiet_hours_end then
    (now() at time zone coalesce((select name from pg_timezone_names where name=quiet_hours_timezone),'Europe/Amsterdam'))::time not between quiet_hours_start and quiet_hours_end
    else (now() at time zone coalesce((select name from pg_timezone_names where name=quiet_hours_timezone),'Europe/Amsterdam'))::time>quiet_hours_end and (now() at time zone coalesce((select name from pg_timezone_names where name=quiet_hours_timezone),'Europe/Amsterdam'))::time<quiet_hours_start end)
   and not exists(select from public.notifications n where n.user_id=v_user_id and n.created_at>now()-interval '24 hours' and n.metadata ? 'challenge_id');
   if v_title is not null then
   perform public.insert_notification(v_user_id,'reward',v_title,v_message||' · +'||NEW.points_earned||' pts',
    jsonb_build_object('challenge_id',NEW.metadata->>'challenge_id','points_earned',NEW.points_earned,'source','bonus'));
   end if;
   return NEW;
 END IF;
 $branch$||needle);
end $patch$;
select cron.schedule('movrr-cycling-evaluation','* * * * *','select cycling.evaluate()');
commit;
