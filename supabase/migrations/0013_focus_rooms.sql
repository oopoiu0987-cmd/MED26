-- MED26 0013 · Forest-inspired shared focus rooms
create table if not exists public.focus_rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  invite_code text not null unique check (invite_code ~ '^[A-Z0-9]{6}$'),
  created_by uuid not null references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  archived_at timestamptz
);

create table if not exists public.focus_room_members (
  room_id uuid not null references public.focus_rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','member')),
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

create table if not exists public.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.focus_rooms(id) on delete cascade,
  created_by uuid not null references public.profiles(id),
  duration_seconds integer not null check (duration_seconds between 60 and 7200),
  started_at timestamptz not null default now(),
  ends_at timestamptz not null,
  status text not null default 'running' check (status in ('running','completed','withered','cancelled')),
  tree text not null default 'sprout' check (tree in ('sprout','pine','oak','cherry')),
  created_at timestamptz not null default now()
);

create table if not exists public.focus_session_members (
  session_id uuid not null references public.focus_sessions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'focusing' check (status in ('focusing','completed','gave_up')),
  joined_at timestamptz not null default now(),
  primary key (session_id, user_id)
);

create index if not exists focus_room_members_user_idx on public.focus_room_members(user_id);
create index if not exists focus_sessions_room_started_idx on public.focus_sessions(room_id, started_at desc);
create index if not exists focus_session_members_user_idx on public.focus_session_members(user_id);

create or replace function public.is_focus_member(p_room uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.focus_room_members m where m.room_id = p_room and m.user_id = coalesce(p_user, auth.uid()));
$$;

create or replace function public.is_focus_owner(p_room uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.focus_room_members m where m.room_id = p_room and m.user_id = coalesce(p_user, auth.uid()) and m.role = 'owner');
$$;

create or replace function public.create_focus_room(p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_code text;
begin
  if auth.uid() is null then raise exception 'login required' using errcode = '42501'; end if;
  v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  insert into public.focus_rooms(name, invite_code, created_by) values (trim(p_name), v_code, auth.uid()) returning id into v_id;
  insert into public.focus_room_members(room_id, user_id, role) values (v_id, auth.uid(), 'owner');
  return v_id;
end $$;

create or replace function public.join_focus_room(p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'login required' using errcode = '42501'; end if;
  select id into v_id from public.focus_rooms where invite_code = upper(trim(p_code)) and archived_at is null;
  if v_id is null then raise exception 'room not found' using errcode = 'P0002'; end if;
  insert into public.focus_room_members(room_id, user_id) values (v_id, auth.uid()) on conflict do nothing;
  return v_id;
end $$;

create or replace function public.start_focus_session(p_room uuid, p_duration_seconds integer, p_tree text default 'sprout')
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_end timestamptz;
begin
  if not public.is_focus_member(p_room) then raise exception 'room member only' using errcode = '42501'; end if;
  if exists (select 1 from public.focus_sessions where room_id = p_room and status = 'running' and ends_at > now()) then raise exception 'room already has a running session' using errcode = '23505'; end if;
  v_end := now() + make_interval(secs => greatest(60, least(p_duration_seconds, 7200)));
  insert into public.focus_sessions(room_id, created_by, duration_seconds, started_at, ends_at, tree) values (p_room, auth.uid(), greatest(60, least(p_duration_seconds, 7200)), now(), v_end, case when p_tree in ('sprout','pine','oak','cherry') then p_tree else 'sprout' end) returning id into v_id;
  insert into public.focus_session_members(session_id, user_id) select v_id, user_id from public.focus_room_members where room_id = p_room;
  return v_id;
end $$;

create or replace function public.give_up_focus_session(p_session uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_room uuid;
begin
  select room_id into v_room from public.focus_sessions where id = p_session;
  if v_room is null or not public.is_focus_member(v_room) then raise exception 'room member only' using errcode = '42501'; end if;
  update public.focus_session_members set status = 'gave_up' where session_id = p_session and user_id = auth.uid();
  update public.focus_sessions set status = 'withered' where id = p_session and status = 'running';
end $$;

create or replace function public.complete_focus_session(p_session uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_room uuid; v_end timestamptz;
begin
  select room_id, ends_at into v_room, v_end from public.focus_sessions where id = p_session;
  if v_room is null or not public.is_focus_member(v_room) then raise exception 'room member only' using errcode = '42501'; end if;
  if now() < v_end then raise exception 'session is still running' using errcode = '22023'; end if;
  update public.focus_session_members set status = 'completed' where session_id = p_session and user_id = auth.uid() and status = 'focusing';
  update public.focus_sessions set status = 'completed' where id = p_session and status = 'running';
end $$;

revoke all on public.focus_rooms, public.focus_room_members, public.focus_sessions, public.focus_session_members from anon, authenticated;
grant select on public.focus_rooms, public.focus_room_members, public.focus_sessions, public.focus_session_members to authenticated;
grant execute on function public.is_focus_member(uuid,uuid), public.is_focus_owner(uuid,uuid), public.create_focus_room(text), public.join_focus_room(text), public.start_focus_session(uuid,integer,text), public.give_up_focus_session(uuid), public.complete_focus_session(uuid) to authenticated;

alter table public.focus_rooms enable row level security;
alter table public.focus_room_members enable row level security;
alter table public.focus_sessions enable row level security;
alter table public.focus_session_members enable row level security;

create policy focus_rooms_select on public.focus_rooms for select to authenticated using (public.is_focus_member(id));
create policy focus_room_members_select on public.focus_room_members for select to authenticated using (public.is_focus_member(room_id));
create policy focus_sessions_select on public.focus_sessions for select to authenticated using (public.is_focus_member(room_id));
create policy focus_session_members_select on public.focus_session_members for select to authenticated using (exists (select 1 from public.focus_sessions s where s.id = session_id and public.is_focus_member(s.room_id)));

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'focus_sessions') then alter publication supabase_realtime add table public.focus_sessions; end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'focus_session_members') then alter publication supabase_realtime add table public.focus_session_members; end if;
exception when undefined_object then null;
end $$;
