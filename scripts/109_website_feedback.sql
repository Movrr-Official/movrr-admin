-- Apply once before enabling /feedback. Only trusted server actions use these objects.
begin;
-- BEGIN GENERATED EMPLOYEE CAPABILITIES
CREATE OR REPLACE FUNCTION public.ops_employee_capabilities(p_role text) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path='' AS $cap$ SELECT coalesce('{"super_admin":["rewards.redeem","rewards.catalog.read","rewards.manage","fulfilment.read","fulfilment.cancel","fulfilment.refund","fulfilment.override","fulfilment.validate","fulfilment.confirm","resources.manage","wallet.read","staff.manage","analytics.view","campaigns.read","campaigns.write","campaigns.launch","campaigns.pause","billing.read","programmes.read","compliance.read","impact.read","org.settings","dashboard.read","users.read","users.manage","users.role.assign","users.role.approve","feedback.manage","waitlist.manage","riders.read","riders.manage","rides.read","rides.verify","rides.settlement.recovery.request","rides.settlement.recovery.review","routes.read","routes.write","routes.approve","campaigns.approve","campaigns.publish","campaigns.archive","rewards.approve","partners.approve","fraud.review","fraud.resolve","incidents.read","incidents.create","incidents.manage","notifications.read","notifications.send","settings.manage","settings.security","exports.execute","privacy.erase","privacy.deletion.monitor","privacy.deletion.escalate","privacy.deletion.operations.review","privacy.deletion.finance.review","privacy.deletion.compliance.review","privacy.deletion.recovery","platform.health.read","platform.jobs.manage","featureflags.manage","billing.manage","workboard.access","analytics.read","reports.read","protips.manage","community.manage","advertisers.manage","authz.inspect","authz.manage","break_glass.use","delegation.manage"],"security_admin":["dashboard.read","notifications.read","analytics.read","analytics.view","privacy.deletion.monitor","privacy.deletion.escalate","privacy.deletion.recovery","users.read","users.role.approve","settings.manage","settings.security","authz.inspect","authz.manage","break_glass.use","delegation.manage","exports.execute","privacy.erase","incidents.read","incidents.manage","fraud.review","reports.read"],"operations_manager":["dashboard.read","notifications.read","analytics.read","analytics.view","campaigns.read","campaigns.write","campaigns.launch","campaigns.pause","campaigns.publish","campaigns.archive","advertisers.manage","community.manage","campaigns.approve","rewards.catalog.read","rewards.manage","fulfilment.read","fulfilment.validate","fulfilment.confirm","fulfilment.cancel","fulfilment.refund","resources.manage","wallet.read","partners.approve","rewards.approve","privacy.deletion.monitor","privacy.deletion.escalate","privacy.deletion.operations.review","rides.settlement.recovery.review","users.read","users.manage","users.role.assign","feedback.manage","waitlist.manage","riders.read","riders.manage","rides.read","rides.verify","routes.read","routes.write","routes.approve","fraud.review","fraud.resolve","incidents.read","incidents.create","incidents.manage","notifications.send","settings.manage","exports.execute","platform.health.read","platform.jobs.manage","billing.read","billing.manage","workboard.access","programmes.read","compliance.read","impact.read","protips.manage","reports.read","authz.inspect","fulfilment.override","staff.manage"],"platform_operator":["dashboard.read","notifications.read","analytics.read","analytics.view","privacy.deletion.monitor","privacy.deletion.escalate","privacy.deletion.operations.review","platform.health.read","platform.jobs.manage","featureflags.manage","incidents.read","incidents.manage","workboard.access","authz.inspect"],"campaign_manager":["dashboard.read","notifications.read","analytics.read","analytics.view","campaigns.read","campaigns.write","campaigns.launch","campaigns.pause","campaigns.publish","campaigns.archive","advertisers.manage","community.manage","routes.read","riders.read","rides.read","exports.execute","workboard.access","reports.read"],"partner_operations_manager":["dashboard.read","notifications.read","analytics.read","analytics.view","rewards.catalog.read","rewards.manage","fulfilment.read","fulfilment.validate","fulfilment.confirm","fulfilment.cancel","fulfilment.refund","resources.manage","wallet.read","partners.approve","rewards.approve","exports.execute","workboard.access","reports.read"],"fraud_analyst":["dashboard.read","notifications.read","analytics.read","analytics.view","fraud.review","fraud.resolve","rides.read","rides.verify","riders.read","incidents.read","incidents.create","users.read","exports.execute","workboard.access"],"trust_safety_analyst":["dashboard.read","notifications.read","analytics.read","analytics.view","users.read","riders.read","rides.read","fraud.review","incidents.read","incidents.create","incidents.manage","notifications.send","workboard.access"],"support_agent":["privacy.deletion.monitor","privacy.deletion.escalate","dashboard.read","notifications.read","analytics.read","analytics.view","users.read","riders.read","rides.read","incidents.create","incidents.read","notifications.send","rewards.catalog.read","fulfilment.read","wallet.read"],"support_lead":["privacy.deletion.monitor","privacy.deletion.escalate","dashboard.read","notifications.read","analytics.read","analytics.view","users.read","riders.read","rides.read","incidents.create","incidents.read","notifications.send","feedback.manage","waitlist.manage","incidents.manage","riders.manage","rewards.catalog.read","fulfilment.read","wallet.read","exports.execute","workboard.access"],"finance_operator":["dashboard.read","notifications.read","analytics.read","analytics.view","rides.settlement.recovery.review","privacy.deletion.monitor","privacy.deletion.finance.review","billing.read","billing.manage","exports.execute","campaigns.read","reports.read","authz.inspect"],"compliance_analyst":["privacy.deletion.monitor","privacy.deletion.compliance.review","dashboard.read","notifications.read","analytics.read","analytics.view","programmes.read","compliance.read","impact.read","campaigns.read","rewards.catalog.read","fulfilment.read","users.read","riders.read","rides.read","billing.read","reports.read","authz.inspect","exports.execute"],"programme_operations_manager":["dashboard.read","notifications.read","analytics.read","analytics.view","programmes.read","compliance.read","impact.read","campaigns.read","riders.read","rides.read","reports.read"],"executive_viewer":["dashboard.read","notifications.read","analytics.read","analytics.view","reports.read","programmes.read","impact.read","campaigns.read","billing.read","compliance.read"],"product_operations":["dashboard.read","notifications.read","analytics.read","analytics.view","routes.read","routes.write","routes.approve","campaigns.read","workboard.access","community.manage","protips.manage","riders.read","rides.read"],"engineering_operations":["dashboard.read","notifications.read","analytics.read","analytics.view","privacy.deletion.monitor","privacy.deletion.escalate","privacy.deletion.operations.review","platform.health.read","platform.jobs.manage","featureflags.manage","incidents.read","incidents.manage","workboard.access","settings.manage","authz.inspect","rides.settlement.recovery.request"]}'::jsonb->p_role,'[]'::jsonb) $cap$;
REVOKE ALL ON FUNCTION public.ops_employee_capabilities(text) FROM PUBLIC,anon,authenticated,service_role;
-- END GENERATED EMPLOYEE CAPABILITIES
create table public.website_feedback (
 id uuid primary key default gen_random_uuid(),
 created_at timestamptz not null default now(),
 locale text not null check (locale in ('en','nl')),
 category text not null check (category in ('general','idea','issue','other')),
 rating smallint check (rating between 1 and 5),
 message text not null check (length(btrim(message)) between 3 and 3000),
 email text check (length(email) between 3 and 254),
 fingerprint text generated always as (md5(lower(btrim(message)))) stored,
 status text not null default 'new' check(status in ('new','reviewing','planned','resolved','duplicate','spam')),
 priority text not null default 'normal' check(priority in ('low','normal','high','urgent')),
 assignee uuid,
 duplicate_of uuid references public.website_feedback on delete set null,
 revision integer not null default 0,
 check ((status='duplicate')=(duplicate_of is not null) and duplicate_of is distinct from id)
);
create index feedback_queue on public.website_feedback(created_at desc,id);
create index feedback_matching on public.website_feedback(fingerprint);
create table public.feedback_activity (
 id bigint generated always as identity primary key,
 feedback_id uuid not null references public.website_feedback on delete cascade,
 actor uuid not null, created_at timestamptz not null default now(),
 changes jsonb not null, note text check(length(note)<=2000)
);
create index feedback_log on public.feedback_activity(feedback_id,created_at desc);
create table public.feedback_limits (
 bucket text primary key, reset_at timestamptz not null, hits integer not null, recent text[] not null default '{}'
);
create index feedback_expiry on public.feedback_limits(reset_at);
alter table public.website_feedback enable row level security;
alter table public.feedback_activity enable row level security;
alter table public.feedback_limits enable row level security;
revoke all on public.website_feedback,public.feedback_activity,public.feedback_limits from public,anon,authenticated,service_role;
grant select on public.website_feedback,public.feedback_activity to service_role;

create function public.submit_website_feedback(p_bucket text,p_locale text,p_category text,p_rating integer,p_message text,p_email text)
returns text language plpgsql security definer set search_path='' as $$
declare n integer; seen text[]; token text := md5(jsonb_build_array(p_message,p_email,p_rating,p_category)::text);
begin
 if p_bucket !~ '^[a-f0-9]{64}$' then raise exception 'Invalid bucket'; end if;
 insert into public.feedback_limits as f(bucket,reset_at,hits) values(p_bucket,now()+interval '15 minutes',1)
 on conflict(bucket) do update set
 hits=case when f.reset_at<=now() then 1 else f.hits+1 end,
 recent=case when f.reset_at<=now() then '{}'::text[] else f.recent end,
 reset_at=case when f.reset_at<=now() then excluded.reset_at else f.reset_at end
 returning hits,recent into n,seen;
 if n>5 then return 'limited'; end if;
 -- Same-source retries count against the limit, but do not create extra tickets.
 if token=any(seen) then return 'ok'; end if;
 update public.feedback_limits set recent=array_append(recent,token) where bucket=p_bucket;
 insert into public.website_feedback(locale,category,rating,message,email)
 values(p_locale,p_category,p_rating,p_message,p_email);
 return 'ok';
end $$;

create function public.triage_feedback(p_id uuid,p_revision integer,p_actor uuid,p_status text,p_priority text,p_assignee uuid,p_duplicate uuid,p_note text)
returns boolean language plpgsql security definer set search_path='' as $$
declare previous public.website_feedback;
begin
 if not exists(select from public.admin_users where user_id=p_actor and public.ops_employee_capabilities(role::text) ? 'feedback.manage')
 or (p_assignee is not null and not exists(select from public.admin_users where user_id=p_assignee and public.ops_employee_capabilities(role::text) ? 'feedback.manage'))
 then raise exception 'Unknown team member'; end if;
 -- Serialize duplicate links so two reviewers cannot create cycles.
 perform pg_catalog.pg_advisory_xact_lock(109,1);
 select * into previous from public.website_feedback where id=p_id for update;
 if not found or previous.revision<>p_revision then return false; end if;
 if p_duplicate is not null and (not exists(select from public.website_feedback where id=p_duplicate and duplicate_of is null)
 or exists(select from public.website_feedback where duplicate_of=p_id)) then return false; end if;
 update public.website_feedback set priority=p_priority,status=p_status,assignee=p_assignee,
 duplicate_of=p_duplicate,revision=revision+1 where id=p_id;
 insert into public.feedback_activity(feedback_id,actor,changes,note) values(p_id,p_actor,
 jsonb_build_object('status',p_status,'priority',p_priority,'assignee',p_assignee,'duplicate',p_duplicate,'revision',p_revision+1),nullif(btrim(p_note),''));
 return true;
end $$;

create function public.feedback_trends() returns table(month date,responses bigint,rated bigint,average_rating numeric)
language sql stable security invoker set search_path='' as $$
 select date_trunc('month',created_at at time zone 'UTC')::date,count(*),count(rating),round(avg(rating),1)
 from public.website_feedback where status not in ('spam','duplicate')
 and created_at>=(date_trunc('month',now() at time zone 'UTC') at time zone 'UTC') - interval '5 months'
 group by 1 order by 1 desc
$$;
revoke execute on function public.submit_website_feedback(text,text,text,integer,text,text),public.triage_feedback(uuid,integer,uuid,text,text,uuid,uuid,text),public.feedback_trends() from public,anon,authenticated;
grant execute on function public.submit_website_feedback(text,text,text,integer,text,text),public.triage_feedback(uuid,integer,uuid,text,text,uuid,uuid,text),public.feedback_trends() to service_role;
-- A single initial reply per ticket. Subsequent conversation stays in the support mailbox.
create table public.feedback_replies (
 feedback_id uuid primary key references public.website_feedback on delete cascade,
 actor uuid not null,
 created_at timestamptz not null default now(),
 body text not null check(length(btrim(body)) between 1 and 3000),
 provider_id text,
 sent_at timestamptz
);
alter table public.feedback_replies enable row level security;
revoke all on public.feedback_replies from public,anon,authenticated,service_role;
grant select,insert,update(provider_id,sent_at) on public.feedback_replies to service_role;
create index feedback_parent on public.website_feedback(duplicate_of) where duplicate_of is not null;
create index feedback_spam on public.website_feedback(created_at) where status='spam';

-- Close dependent tickets without retaining the original message or breaking their own expiry.
create function public.expire_website_feedback() returns void
language plpgsql security invoker set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(109,1);
 delete from public.feedback_limits where reset_at<=now();
 update public.website_feedback child set status='resolved',duplicate_of=null,revision=child.revision+1
 from public.website_feedback parent where parent.id=child.duplicate_of and
 (parent.created_at<=now()-interval '12 months' or (parent.status='spam' and parent.created_at<=now()-interval '30 days'));
 delete from public.website_feedback where created_at<=now()-interval '12 months'
 or (status='spam' and created_at<=now()-interval '30 days');
end $$;
revoke all on function public.expire_website_feedback() from public,anon,authenticated,service_role;
select cron.schedule('movrr-website-feedback-retention','23 * * * *','select public.expire_website_feedback()');
notify pgrst,'reload schema';
commit;
