-- Apply before deploying the rider feedback endpoint. Existing website tickets stay anonymous.
begin;
alter table public.website_feedback add column origin text not null default 'website'
  check (origin in ('website','account','ride_summary'));

create table public.mobile_feedback (
  feedback_id uuid primary key references public.website_feedback(id) on delete cascade,
  rider_id uuid references public.rider(id) on delete set null,
  request_id uuid not null,
  diagnostics jsonb check (jsonb_typeof(diagnostics)='object' and octet_length(diagnostics::text)<=512),
  screenshot text check (length(screenshot)<=700000),
  unique (rider_id,request_id)
);
alter table public.mobile_feedback enable row level security;
revoke all on public.mobile_feedback from public,anon,authenticated,service_role;
grant select(feedback_id,diagnostics,screenshot) on public.mobile_feedback to service_role;

insert into public.rider_badge_definition(code,name,short_label,description,category,is_active,is_hero_eligible)
values ('feedback_hero','Feedback Hero','Feedback Hero','Contributed feedback reviewed by MOVRR.','engagement',true,true)
on conflict(code) do nothing;

create function public.submit_mobile_feedback(
  p_user uuid,p_rider uuid,p_request uuid,p_origin text,p_locale text,p_category text,
  p_rating integer,p_message text,p_reply boolean,p_diagnostics jsonb,p_screenshot text
) returns text language plpgsql security definer set search_path='' as $$
declare
  address text;
  ticket uuid;
  hits_now integer;
  bucket_key text := 'mobile:' || p_rider::text;
  fingerprint_key text := md5(lower(btrim(p_message)));
begin
  if p_origin not in ('account','ride_summary') or p_request is null
    or length(btrim(p_message)) not between 10 and 3000 then return 'invalid'; end if;
  select u.email into address from auth.users u join public.rider r on r.user_id=u.id
  where u.id=p_user and r.id=p_rider and r.status='active' and u.deleted_at is null
    and public.account_identity_active(p_user)
    and (not p_reply or (u.email_confirmed_at is not null and u.email is not null));
  if not found then return 'denied'; end if;
  perform pg_advisory_xact_lock(hashtextextended(bucket_key,110));
  if exists(select from public.mobile_feedback where rider_id=p_rider and request_id=p_request)
    then return 'ok'; end if;

  insert into public.feedback_limits as f(bucket,reset_at,hits) values(bucket_key,now()+interval '15 minutes',1)
  on conflict(bucket) do update set
    hits=case when f.reset_at<=now() then 1 else f.hits+1 end,
    reset_at=case when f.reset_at<=now() then excluded.reset_at else f.reset_at end
  returning hits into hits_now;
  if hits_now>5 then return 'limited'; end if;
  if exists(select from public.mobile_feedback m join public.website_feedback w on w.id=m.feedback_id
    where m.rider_id=p_rider and w.fingerprint=fingerprint_key and w.created_at>now()-interval '15 minutes')
    then return 'duplicate'; end if;
  insert into public.website_feedback(origin,locale,category,rating,message,email)
  values(p_origin,p_locale,p_category,p_rating,btrim(p_message),case when p_reply then address end)
  returning id into ticket;
  insert into public.mobile_feedback(feedback_id,rider_id,request_id,diagnostics,screenshot)
  values(ticket,p_rider,p_request,p_diagnostics,p_screenshot);
  return 'ok';
end $$;
revoke all on function public.submit_mobile_feedback(uuid,uuid,uuid,text,text,text,integer,text,boolean,jsonb,text) from public,anon,authenticated;
grant execute on function public.submit_mobile_feedback(uuid,uuid,uuid,text,text,text,integer,text,boolean,jsonb,text) to service_role;

-- Only explicit staff triage produces activity. Retention and automatic duplicate
-- closure must never trigger an award. Respect prior awards, including revocations.
create function public.award_feedback_hero() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into public.rider_badge_award(rider_id,badge_definition_id,source)
  select m.rider_id,b.id,'system_rule'
  from public.mobile_feedback m
  join public.website_feedback w on w.id=m.feedback_id
  join public.rider r on r.id=m.rider_id and r.status='active'
  join public.rider_badge_definition b on b.code='feedback_hero' and b.is_active
  where m.feedback_id=new.feedback_id and w.status=new.changes->>'status'
    and w.duplicate_of is null and public.account_identity_active(r.user_id)
  on conflict (rider_id,badge_definition_id) do nothing;
  return new;
end $$;
revoke all on function public.award_feedback_hero() from public,anon,authenticated,service_role;
create trigger award_feedback_hero after insert on public.feedback_activity
for each row when ((new.changes->>'status') in ('planned','resolved')) execute function public.award_feedback_hero();
notify pgrst,'reload schema';
commit;
