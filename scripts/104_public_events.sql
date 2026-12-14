-- Website events are separate from in-app rides, points and redemption.
begin;
create table public.city_event (
 id uuid primary key default gen_random_uuid(),
 slug text unique not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug)<=90),
 status text not null default 'draft' check(status in ('draft','published','cancelled')),
 category text not null check(category in ('ride','meetup','workshop','partner')),
 photo text not null check(photo in ('group','cafe','lane','rotterdam','stop')),
 title_en text not null, title_nl text not null,
 description_en text not null, description_nl text not null,
 city text not null, meeting text not null, host text not null,
 starts_at timestamptz not null, ends_at timestamptz not null check(ends_at>starts_at),
 capacity integer not null check(capacity between 1 and 500),
 version integer not null default 1,
 updated_by uuid not null,
 updated_at timestamptz not null default now()
);
create index city_event_upcoming on public.city_event(starts_at) where status='published';
create table public.city_event_guest (
 id uuid primary key default gen_random_uuid(),
 event_id uuid not null references public.city_event,
 name text not null check(length(trim(name)) between 1 and 100),
 email text not null check(length(email)<=254 and email=lower(trim(email))),
 created_at timestamptz not null default now(),
 unique(event_id,email)
);
create table public.city_event_log (
 event_id uuid not null references public.city_event,
 actor uuid not null, action text not null, logged_at timestamptz not null default now()
);
create table public.city_event_limit (
 fingerprint text primary key, since timestamptz not null, attempts integer not null
);
alter table public.city_event enable row level security;
alter table public.city_event_guest enable row level security;
alter table public.city_event_log enable row level security;
alter table public.city_event_limit enable row level security;
revoke all on public.city_event,public.city_event_guest,public.city_event_log,public.city_event_limit from public,anon,authenticated,service_role;
grant select,insert,update on public.city_event to service_role;
grant select on public.city_event_guest to service_role;

create function public.check_city_event() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' then
  if old.slug<>new.slug or old.status='cancelled' then raise exception 'immutable event'; end if;
  if old.status='published' and new.status='draft' and exists(select from public.city_event_guest where event_id=old.id)
    then raise exception 'use cancellation'; end if;
  if new.capacity < (select count(*) from public.city_event_guest where event_id=old.id)
    then raise exception 'capacity below bookings'; end if;
  new.version:=old.version+1;
 end if;
 new.updated_at:=now();
 return new;
end $$;
create trigger check_event before update on public.city_event for each row execute function public.check_city_event();
create function public.log_city_event() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.city_event_log values(new.id,new.updated_by,tg_op||' '||new.status||' v'||new.version,now());
 return new;
end $$;
create trigger log_event after insert or update on public.city_event for each row execute function public.log_city_event();

create function public.list_city_events(p_slug text default null)
returns setof jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'id',e.id,'slug',e.slug,'status',e.status,'category',e.category,'photo',e.photo,
  'title_en',e.title_en,'title_nl',e.title_nl,'description_en',e.description_en,'description_nl',e.description_nl,
  'city',e.city,'host',e.host,'meeting',e.meeting,'starts_at',e.starts_at,'ends_at',e.ends_at,
  'remaining',e.capacity-(select count(*) from public.city_event_guest g where g.event_id=e.id))
 from public.city_event e
 where (p_slug is null and e.status='published' and e.starts_at>now())
 or (p_slug=e.slug and e.status in ('published','cancelled'))
 order by e.starts_at,e.id
$$;

create function public.join_city_event(p_id uuid,p_name text,p_email text,p_hash text)
returns text language plpgsql security definer set search_path='' as $$
declare e public.city_event; n int;
begin
 if p_hash is null or p_hash !~ '^[a-f0-9]{64}$' then return 'invalid'; end if;
 delete from public.city_event_limit where since<now()-interval '1 hour';
 insert into public.city_event_limit as l values(p_hash,now(),1)
 on conflict (fingerprint) do update set attempts=l.attempts+1 returning attempts into n;
 if n>8 then return 'limited'; end if;
 select * into e from public.city_event where id=p_id for update;
 if not found or e.status<>'published' or e.starts_at<=clock_timestamp() then return 'closed'; end if;
 if (select count(*) from public.city_event_guest where event_id=e.id)>=e.capacity then return 'full'; end if;
 insert into public.city_event_guest(event_id,name,email) values(e.id,trim(p_name),lower(trim(p_email)))
 on conflict(event_id,email) do nothing;
 return 'joined';
end $$;

create function public.remove_city_event_guest(p_event uuid,p_guest uuid,p_actor uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.city_event where id=p_event for update;
 delete from public.city_event_guest where event_id=p_event and id=p_guest;
 if not found then raise exception 'missing guest'; end if;
 insert into public.city_event_log values(p_event,p_actor,'remove guest',now());
end $$;
revoke all on function public.check_city_event(),public.log_city_event(),public.list_city_events(text),public.join_city_event(uuid,text,text,text),public.remove_city_event_guest(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.list_city_events(text),public.join_city_event(uuid,text,text,text),public.remove_city_event_guest(uuid,uuid,uuid) to service_role;
commit;
