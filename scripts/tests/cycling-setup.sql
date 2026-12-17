-- Only for disposable Postgres databases.
create role anon;
create role authenticated;
create role service_role;
create schema cron;
create function cron.schedule(text,text,text) returns int language sql as 'select 1';
create table rider(id uuid primary key,user_id uuid,status text);
create table ride_session(id uuid primary key,rider_id uuid,status text,verification_result jsonb,metadata jsonb, started_at timestamptz);
create table community_ride(id uuid primary key,status text, title text,scheduled_at timestamptz,distance_km numeric,meeting_point_lat float8,meeting_point_lng float8,moderation_state text);
create table ride_gps_point(session_id uuid,lat float8,lon float8,accuracy_m float8,recorded_at timestamptz,evidence_sequence int,filter_status text);
create table community_ride_participant(community_ride_id uuid,rider_id uuid,status text,joined_at timestamptz);
create table ride_reward_settlement(ride_session_id uuid,rider_id uuid,status text,award_status text,settled_at timestamptz);
create table ride_reward_execution_receipt(session_id uuid);
create table ride_completion_manifest(session_id uuid,ended_at timestamptz,server_metrics jsonb);
create table reward_transactions(id uuid primary key default gen_random_uuid(),rider_id uuid,points_earned int,source text,bonus_type text,metadata jsonb);
create table rider_badge_definition(id uuid default gen_random_uuid(),code text,name text,short_label text,description text,category text,is_active boolean,is_hero_eligible boolean);
create table rider_badge_award(rider_id uuid,badge_definition_id uuid,source text,metadata jsonb,unique(rider_id,badge_definition_id));
create table admin_users(user_id uuid,role text);
create function account_identity_active(uuid) returns boolean language sql as 'select true';
create function ops_employee_capabilities(text) returns jsonb language sql as $$select '["rewards.manage"]'::jsonb$$;
create function notify_reward_transaction() returns trigger language plpgsql as $$
declare v_user_id uuid;v_title text;v_message text;
begin
select user_id into v_user_id from public.rider where id=new.rider_id;
IF NEW.source = 'bonus' THEN return new; end if;return new;
end $$;
create table user_preferences(user_id uuid,language text,notifications boolean,notify_reward_milestones boolean,notify_earnings_updates boolean,quiet_hours_enabled boolean,quiet_hours_start time,quiet_hours_end time,quiet_hours_timezone text);
create table notifications(user_id uuid,created_at timestamptz,metadata jsonb);
create function insert_notification(uuid,text,text,text,jsonb) returns void language sql as $$insert into public.notifications values($1,now(),$5)$$;
create trigger alert after insert on reward_transactions for each row execute function notify_reward_transaction();
