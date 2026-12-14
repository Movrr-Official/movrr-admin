-- Run against an isolated database after migration 104.
begin;
set local role service_role;
do $$
declare
 actor uuid := gen_random_uuid();
 eid uuid; guest uuid; result text; hash text:=repeat('a',64);
begin
 if has_table_privilege('anon','public.city_event_guest','select') or
    has_function_privilege('authenticated','public.join_city_event(uuid,text,text,text)','execute')
 then raise exception 'Unexpected client access'; end if;
 insert into public.city_event(slug,category,photo,title_en,title_nl,description_en,description_nl,city,meeting,host,starts_at,ends_at,capacity,updated_by)
 values('test-ride','ride','group','Ride','Rit','Meet','Samen','Utrecht','Station','MOVRR',now()+interval '1 day',now()+interval '2 days',2,actor) returning id into eid;
 if exists(select from public.list_city_events('test-ride')) or public.join_city_event(eid,'Test','one@example.org',hash)<>'closed' then raise exception 'draft leak'; end if;
 update public.city_event set status='published' where id=eid;
 if not exists(select from public.list_city_events('test-ride') e where (e->>'remaining')::int=2 and not e?'updated_by') then raise exception 'bad listing'; end if;
 foreach result in array array['one@example.org','ONE@example.org','two@example.org'] loop
  if public.join_city_event(eid,'Test',result,hash)<>'joined' then raise exception 'join failed'; end if;
 end loop;
 if public.join_city_event(eid,'Test','three@example.org',hash)<>'full' then raise exception 'oversold'; end if;
 begin
  update public.city_event set capacity=1 where id=eid;
  raise exception 'capacity violation';
 exception when raise_exception then
  if sqlerrm<>'capacity below bookings' then raise; end if;
 end;
 select id into guest from public.city_event_guest where event_id=eid limit 1;
 perform public.remove_city_event_guest(eid,guest,actor);
 if public.join_city_event(eid,'Test','three@example.org',hash)<>'joined' then raise exception 'failed rebooking'; end if;
 update public.city_event set status='cancelled' where id=eid;
 if public.join_city_event(eid,'Test','four@example.org',hash)<>'closed' or exists(select from public.list_city_events() e where e->>'slug'='test-ride') then raise exception 'cancelled event available'; end if;
 perform public.join_city_event(eid,'Test','four@example.org',hash);
 if public.join_city_event(eid,'Test','four@example.org',hash)<>'limited' then raise exception 'rate limiter'; end if;
end $$;
rollback;
