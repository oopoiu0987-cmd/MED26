-- MED26 focus audit: no records are deleted, no profile SELECT policy is broadened.
-- Apply with the normal migration/deployment workflow; this file was tested only locally.

create or replace function public.is_focus_member(p_room uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and coalesce(p_user, auth.uid()) = auth.uid()
    and exists (select 1 from public.focus_room_members m where m.room_id = p_room and m.user_id = auth.uid());
$$;
create or replace function public.is_focus_owner(p_room uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and coalesce(p_user, auth.uid()) = auth.uid()
    and exists (select 1 from public.focus_room_members m where m.room_id = p_room and m.user_id = auth.uid() and m.role = 'owner');
$$;

-- Scoped names only: inner profile joins otherwise disappear under self-only profiles RLS.
create or replace function public.get_focus_room_members(p_room uuid)
returns table(room_id uuid, user_id uuid, role text, joined_at timestamptz, profile jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_focus_member(p_room) then raise exception 'room member only' using errcode = '42501'; end if;
  return query select m.room_id, m.user_id, m.role, m.joined_at,
    jsonb_build_object('full_name', p.full_name, 'email', null)
    from public.focus_room_members m left join public.profiles p on p.id = m.user_id
    where m.room_id = p_room order by m.joined_at, m.user_id;
end $$;
create or replace function public.get_focus_session_members(p_session uuid)
returns table(session_id uuid, user_id uuid, status text, joined_at timestamptz, profile jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare v_room uuid;
begin
  select s.room_id into v_room from public.focus_sessions s where s.id = p_session;
  if v_room is null or not public.is_focus_member(v_room) then raise exception 'room member only' using errcode = '42501'; end if;
  return query select m.session_id, m.user_id, m.status, m.joined_at,
    jsonb_build_object('full_name', p.full_name, 'email', null)
    from public.focus_session_members m left join public.profiles p on p.id = m.user_id
    where m.session_id = p_session order by m.joined_at, m.user_id;
end $$;

-- Internal, authoritative repair: lock a user's stats before computing, so simultaneous
-- session completions cannot overwrite one another with stale aggregate snapshots.
create or replace function public.focus_member_seconds(p_duration integer, p_start timestamptz, p_end timestamptz, p_join timestamptz)
returns integer language sql immutable set search_path = '' as $$
  select least(p_duration, greatest(0, ceil(extract(epoch from p_end - greatest(p_start, p_join)))::integer));
$$;

create or replace function public.rebuild_focus_progress(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_total bigint; v_success integer; v_withered integer; v_points integer; v_level integer; v_branch text;
begin
  insert into public.focus_user_stats(user_id) values (p_user) on conflict (user_id) do nothing;
  perform 1 from public.focus_user_stats where user_id = p_user for update;
  select coalesce(sum(d.seconds) filter (where d.status = 'completed' and d.member_status = 'completed'), 0),
         count(*) filter (where d.status = 'completed' and d.member_status = 'completed' and d.seconds > 0),
         count(*) filter (where d.status = 'withered'),
         coalesce(sum(greatest(1, floor(d.seconds / 6.0)::integer)) filter (where d.status = 'completed' and d.member_status = 'completed' and d.seconds > 0), 0)
    into v_total, v_success, v_withered, v_points
    from (select s.status, sm.status as member_status,
      public.focus_member_seconds(s.duration_seconds, s.started_at, s.ends_at, sm.joined_at) as seconds
      from public.focus_session_members sm join public.focus_sessions s on s.id = sm.session_id where sm.user_id = p_user) d;
  v_level := greatest(1, floor(sqrt(v_points / 100.0))::integer + 1);
  v_branch := case when v_success >= 50 then 'ancient' when v_success >= 20 then 'forest' when v_success >= 10 then 'grove' when v_success >= 3 then 'sapling' else 'seed' end;
  update public.focus_user_stats set total_focus_seconds = v_total, successful_sessions = v_success,
    withered_sessions = v_withered, points = v_points, level = v_level, tree_branch = v_branch, updated_at = clock_timestamp()
    where user_id = p_user;
  insert into public.focus_user_achievements(user_id, achievement_code)
    select p_user, a.code from public.focus_achievements a where
      case a.code
        when 'first_focus' then v_success >= 1
        when 'one_hour' then v_total >= 3600
        when 'five_sessions' then v_success >= 5
        when 'focus_forest' then v_points >= 5000
        when 'focus_master' then v_level >= 10
        else a.threshold_points <= v_points
      end
    on conflict (user_id, achievement_code) do nothing;
  -- Previously earned badges are retained: a migration must not erase user achievements.
end $$;

create or replace function public.refresh_focus_progress()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  if old.status <> 'running' or new.status not in ('completed', 'withered') then return new; end if;
  -- Every transaction touches shared stats rows in the same user order.
  for v_user in select sm.user_id from public.focus_session_members sm where sm.session_id = new.id order by sm.user_id loop
    perform public.rebuild_focus_progress(v_user);
  end loop;
  return new;
end $$;

create or replace function public.complete_focus_session(p_session uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_room uuid; v_status text; v_end timestamptz;
begin
  if auth.uid() is null then raise exception 'login required' using errcode = '42501'; end if;
  select s.room_id into v_room from public.focus_sessions s where s.id = p_session;
  if v_room is null or not public.is_focus_member(v_room) then raise exception 'room member only' using errcode = '42501'; end if;
  -- The room lock is shared by start/join/complete/give-up, before taking session locks.
  perform 1 from public.focus_rooms where id = v_room for update;
  select s.status, s.ends_at into v_status, v_end from public.focus_sessions s where s.id = p_session for update;
  if v_status <> 'running' then return; end if;
  if clock_timestamp() < v_end then raise exception 'session is still running' using errcode = '22023'; end if;
  update public.focus_session_members set status = 'completed' where session_id = p_session and status = 'focusing';
  update public.focus_sessions set status = 'completed' where id = p_session and status = 'running';
end $$;

create or replace function public.give_up_focus_session(p_session uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_room uuid; v_status text; v_end timestamptz;
begin
  if auth.uid() is null then raise exception 'login required' using errcode = '42501'; end if;
  select s.room_id into v_room from public.focus_sessions s where s.id = p_session;
  if v_room is null or not public.is_focus_member(v_room) then raise exception 'room member only' using errcode = '42501'; end if;
  perform 1 from public.focus_rooms where id = v_room for update;
  select s.status, s.ends_at into v_status, v_end from public.focus_sessions s where s.id = p_session for update;
  if v_status <> 'running' then return; end if;
  if not exists (select 1 from public.focus_session_members sm where sm.session_id = p_session and sm.user_id = auth.uid() and sm.status = 'focusing') then
    raise exception 'session participant only' using errcode = '42501';
  end if;
  -- A late click cannot turn an already successful elapsed session into a failure.
  if clock_timestamp() >= v_end then perform public.complete_focus_session(p_session); return; end if;
  update public.focus_session_members set status = 'gave_up' where session_id = p_session and status = 'focusing';
  update public.focus_sessions set status = 'withered' where id = p_session and status = 'running';
end $$;

create or replace function public.create_focus_room(p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_code text; v_try integer;
begin
  if auth.uid() is null then raise exception 'login required' using errcode = '42501'; end if;
  if p_name is null or char_length(trim(p_name)) not between 1 and 80 then raise exception 'invalid room name' using errcode = '22023'; end if;
  -- A six-character invite collision is retryable, not a failed room creation.
  for v_try in 1..10 loop
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    insert into public.focus_rooms(name, invite_code, created_by) values (trim(p_name), v_code, auth.uid())
      on conflict (invite_code) do nothing returning id into v_id;
    if v_id is not null then
      insert into public.focus_room_members(room_id, user_id, role) values (v_id, auth.uid(), 'owner');
      return v_id;
    end if;
  end loop;
  raise exception 'invite code generation failed' using errcode = '23505';
end $$;

create or replace function public.join_focus_room(p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_session uuid;
begin
  if auth.uid() is null then raise exception 'login required' using errcode = '42501'; end if;
  if p_code is null or upper(trim(p_code)) !~ '^[A-Z0-9]{6}$' then raise exception 'invalid invite code' using errcode = '22023'; end if;
  select r.id into v_id from public.focus_rooms r where r.invite_code = upper(trim(p_code)) and r.archived_at is null for update;
  if v_id is null then raise exception 'room not found' using errcode = 'P0002'; end if;
  insert into public.focus_room_members(room_id, user_id) values (v_id, auth.uid()) on conflict (room_id, user_id) do nothing;
  -- Joining an active room immediately joins its shared tree, without requiring a second start click.
  select s.id into v_session from public.focus_sessions s where s.room_id = v_id and s.status = 'running' and s.ends_at > clock_timestamp() order by s.started_at desc limit 1;
  if v_session is not null then
    insert into public.focus_session_members(session_id, user_id, joined_at) values (v_session, auth.uid(), clock_timestamp()) on conflict (session_id, user_id) do nothing;
  end if;
  return v_id;
end $$;

create or replace function public.start_focus_session(p_room uuid, p_duration_seconds integer, p_tree text default 'sprout')
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_expired uuid; v_now timestamptz; v_tree text;
begin
  if auth.uid() is null or not public.is_focus_member(p_room) then raise exception 'room member only' using errcode = '42501'; end if;
  if p_duration_seconds is null or p_duration_seconds not between 60 and 18000 then raise exception 'invalid focus duration' using errcode = '22023'; end if;
  perform 1 from public.focus_rooms where id = p_room and archived_at is null for update;
  if not found then raise exception 'room not found' using errcode = 'P0002'; end if;
  -- Finish stale rows before creating another; the room lock serializes simultaneous starts.
  for v_expired in select s.id from public.focus_sessions s where s.room_id = p_room and s.status = 'running' and s.ends_at <= clock_timestamp() order by s.started_at loop
    perform public.complete_focus_session(v_expired);
  end loop;
  select s.id into v_id from public.focus_sessions s where s.room_id = p_room and s.status = 'running' order by s.started_at desc limit 1;
  if v_id is not null then
    insert into public.focus_session_members(session_id, user_id, joined_at)
      select v_id, m.user_id, clock_timestamp() from public.focus_room_members m where m.room_id = p_room on conflict (session_id, user_id) do nothing;
    return v_id;
  end if;
  v_now := clock_timestamp();
  v_tree := case when p_tree in ('sprout','pine','oak','cherry','rose','tulip','sunflower','lavender','cactus') then p_tree else 'sprout' end;
  insert into public.focus_sessions(room_id, created_by, duration_seconds, started_at, ends_at, tree)
    values (p_room, auth.uid(), p_duration_seconds, v_now, v_now + make_interval(secs => p_duration_seconds), v_tree) returning id into v_id;
  insert into public.focus_session_members(session_id, user_id, joined_at)
    select v_id, m.user_id, v_now from public.focus_room_members m where m.room_id = p_room on conflict (session_id, user_id) do nothing;
  return v_id;
end $$;

create or replace function public.get_focus_analytics(p_period text default 'week')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_start timestamptz; v_total bigint; v_success integer; v_withered integer;
  v_points integer; v_level integer; v_branch text; v_daily jsonb;
begin
  if auth.uid() is null then raise exception 'login required' using errcode = '42501'; end if;
  -- UTC boundaries and day buckets must agree, regardless of the database timezone.
  v_start := date_trunc(case when lower(p_period) = 'month' then 'month' else 'week' end, clock_timestamp() at time zone 'UTC') at time zone 'UTC';
  select coalesce(sum(public.focus_member_seconds(s.duration_seconds, s.started_at, s.ends_at, sm.joined_at)) filter (where s.status = 'completed' and sm.status = 'completed'), 0),
         count(*) filter (where s.status = 'completed' and sm.status = 'completed' and public.focus_member_seconds(s.duration_seconds, s.started_at, s.ends_at, sm.joined_at) > 0), count(*) filter (where s.status = 'withered')
    into v_total, v_success, v_withered
    from public.focus_sessions s join public.focus_session_members sm on sm.session_id = s.id
    where sm.user_id = auth.uid() and s.status in ('completed','withered') and s.started_at >= v_start;
  select us.points, us.level, us.tree_branch into v_points, v_level, v_branch from public.focus_user_stats us where us.user_id = auth.uid();
  select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'minutes', d.minutes) order by d.day), '[]'::jsonb) into v_daily
    from (select to_char(s.started_at at time zone 'UTC', 'YYYY-MM-DD') as day,
      floor(coalesce(sum(public.focus_member_seconds(s.duration_seconds, s.started_at, s.ends_at, sm.joined_at)) filter (where s.status = 'completed' and sm.status = 'completed'), 0) / 60)::integer as minutes
      from public.focus_sessions s join public.focus_session_members sm on sm.session_id = s.id
      where sm.user_id = auth.uid() and s.status in ('completed','withered') and s.started_at >= v_start group by 1) d;
  return jsonb_build_object('period', case when lower(p_period) = 'month' then 'month' else 'week' end, 'from', v_start,
    'total_focus_seconds', v_total, 'successful_sessions', v_success, 'withered_sessions', v_withered,
    'success_rate', case when v_success + v_withered = 0 then 0 else round(v_success::numeric * 100 / (v_success + v_withered), 1) end,
    'points', coalesce(v_points,0), 'level', coalesce(v_level,1), 'tree_branch', coalesce(v_branch,'seed'), 'daily', v_daily);
end $$;

-- Repair historic focusing members and elapsed rows without deleting session history.
update public.focus_session_members sm set status = 'completed' from public.focus_sessions s
  where s.id = sm.session_id and s.status = 'completed' and sm.status <> 'completed';
update public.focus_session_members sm set status = 'gave_up' from public.focus_sessions s
  where s.id = sm.session_id and s.status in ('withered','cancelled') and sm.status <> 'gave_up';
do $$ declare v_cutoff timestamptz := clock_timestamp();
begin
  update public.focus_session_members sm set status = 'completed' from public.focus_sessions s
    where s.id = sm.session_id and s.status = 'running' and s.ends_at <= v_cutoff and sm.status = 'focusing';
  update public.focus_sessions set status = 'completed' where status = 'running' and ends_at <= v_cutoff;
end $$;
-- Legacy simultaneous future starts: retain the latest running tree; retain other records as cancelled.
with duplicates as (
  select id, row_number() over (partition by room_id order by started_at desc, created_at desc, id desc) as position
  from public.focus_sessions where status = 'running'
)
update public.focus_sessions s set status = 'cancelled' from duplicates d where s.id = d.id and d.position > 1;
update public.focus_session_members sm set status = 'gave_up' from public.focus_sessions s
  where s.id = sm.session_id and s.status = 'cancelled' and sm.status = 'focusing';
create unique index if not exists focus_one_running_session_per_room on public.focus_sessions(room_id) where status = 'running';

do $$ declare v_user uuid;
begin
  for v_user in select ids.user_id from (
    select user_id from public.focus_session_members union select user_id from public.focus_user_stats
  ) ids order by ids.user_id loop
    perform public.rebuild_focus_progress(v_user);
  end loop;
end $$;

-- Default function EXECUTE is PUBLIC in PostgreSQL: table grants do not close RPC access.
revoke all on function public.is_focus_member(uuid,uuid), public.is_focus_owner(uuid,uuid),
  public.create_focus_room(text), public.join_focus_room(text), public.start_focus_session(uuid,integer,text),
  public.give_up_focus_session(uuid), public.complete_focus_session(uuid), public.get_focus_analytics(text),
  public.get_focus_room_members(uuid), public.get_focus_session_members(uuid), public.refresh_focus_progress(),
  public.rebuild_focus_progress(uuid), public.focus_member_seconds(integer,timestamptz,timestamptz,timestamptz) from public, anon, authenticated;
grant execute on function public.is_focus_member(uuid,uuid), public.is_focus_owner(uuid,uuid),
  public.create_focus_room(text), public.join_focus_room(text), public.start_focus_session(uuid,integer,text),
  public.give_up_focus_session(uuid), public.complete_focus_session(uuid), public.get_focus_analytics(text),
  public.get_focus_room_members(uuid), public.get_focus_session_members(uuid) to authenticated;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'focus_room_members') then
    alter publication supabase_realtime add table public.focus_room_members;
  end if;
exception when undefined_object then null;
end $$;
