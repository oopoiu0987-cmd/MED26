-- MED26: allow custom focus sessions from 1 minute up to 5 hours.
alter table public.focus_sessions drop constraint if exists focus_sessions_duration_seconds_check;
alter table public.focus_sessions add constraint focus_sessions_duration_seconds_check check (duration_seconds between 60 and 18000);

create or replace function public.start_focus_session(p_room uuid, p_duration_seconds integer, p_tree text default 'sprout')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_end timestamptz;
  v_tree text;
begin
  if not public.is_focus_member(p_room) then raise exception 'room member only' using errcode = '42501'; end if;
  select id into v_id from public.focus_sessions where room_id = p_room and status = 'running' and ends_at > now() order by started_at desc limit 1;
  if v_id is not null then
    insert into public.focus_session_members(session_id, user_id)
      select v_id, user_id from public.focus_room_members where room_id = p_room
      on conflict (session_id, user_id) do nothing;
    return v_id;
  end if;
  v_tree := case when p_tree in ('sprout','pine','oak','cherry','rose','tulip','sunflower','lavender','cactus') then p_tree else 'sprout' end;
  v_end := now() + make_interval(secs => greatest(60, least(p_duration_seconds, 18000)));
  insert into public.focus_sessions(room_id, created_by, duration_seconds, started_at, ends_at, tree)
    values (p_room, auth.uid(), greatest(60, least(p_duration_seconds, 18000)), now(), v_end, v_tree)
    returning id into v_id;
  insert into public.focus_session_members(session_id, user_id)
    select v_id, user_id from public.focus_room_members where room_id = p_room
    on conflict (session_id, user_id) do nothing;
  return v_id;
end $$;

grant execute on function public.start_focus_session(uuid,integer,text) to authenticated;
