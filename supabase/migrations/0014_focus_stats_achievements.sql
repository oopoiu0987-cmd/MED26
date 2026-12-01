-- MED26 0014 · Focus analytics, levels, achievements and branching trees
create table if not exists public.focus_user_stats (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  total_focus_seconds bigint not null default 0,
  successful_sessions integer not null default 0,
  withered_sessions integer not null default 0,
  points integer not null default 0,
  level integer not null default 1,
  tree_branch text not null default 'seed' check (tree_branch in ('seed','sapling','grove','forest','ancient')),
  updated_at timestamptz not null default now()
);

create table if not exists public.focus_achievements (
  code text primary key,
  title text not null,
  description text not null,
  icon text not null,
  threshold_points integer not null check (threshold_points >= 0)
);

create table if not exists public.focus_user_achievements (
  user_id uuid not null references public.profiles(id) on delete cascade,
  achievement_code text not null references public.focus_achievements(code) on delete cascade,
  earned_at timestamptz not null default now(),
  primary key (user_id, achievement_code)
);

insert into public.focus_achievements(code, title, description, icon, threshold_points) values
  ('first_focus', 'أول شتلة', 'أكملت أول جلسة تركيز بنجاح.', '🌱', 1),
  ('one_hour', 'ساعة ثابتة', 'جمعت ساعة تركيز ناجحة.', '🌿', 600),
  ('five_sessions', 'رفيق التركيز', 'أكملت خمس جلسات تركيز.', '🌳', 1250),
  ('focus_forest', 'غابة MED26', 'وصلت إلى 5000 نقطة تركيز.', '🌲', 5000),
  ('focus_master', 'حارس الغابة', 'وصلت إلى المستوى 10.', '🏆', 9000)
on conflict (code) do update set title = excluded.title, description = excluded.description, icon = excluded.icon, threshold_points = excluded.threshold_points;

create index if not exists focus_user_achievements_user_idx on public.focus_user_achievements(user_id);

create or replace function public.refresh_focus_progress()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_member record;
  v_points integer;
  v_success integer;
  v_total bigint;
  v_level integer;
  v_branch text;
begin
  if old.status = new.status or new.status not in ('completed','withered') then return new; end if;
  for v_member in select user_id from public.focus_session_members where session_id = new.id loop
    insert into public.focus_user_stats(user_id) values (v_member.user_id) on conflict (user_id) do nothing;
    update public.focus_user_stats
      set total_focus_seconds = total_focus_seconds + case when new.status = 'completed' then new.duration_seconds else 0 end,
          successful_sessions = successful_sessions + case when new.status = 'completed' then 1 else 0 end,
          withered_sessions = withered_sessions + case when new.status = 'withered' then 1 else 0 end,
          points = points + case when new.status = 'completed' then greatest(1, floor(new.duration_seconds / 6.0)::integer) else 0 end,
          updated_at = now()
      where user_id = v_member.user_id
      returning points, successful_sessions, total_focus_seconds into v_points, v_success, v_total;
    v_level := greatest(1, floor(sqrt(v_points / 100.0))::integer + 1);
    v_branch := case when v_success >= 50 then 'ancient' when v_success >= 20 then 'forest' when v_success >= 10 then 'grove' when v_success >= 3 then 'sapling' else 'seed' end;
    update public.focus_user_stats set level = v_level, tree_branch = v_branch where user_id = v_member.user_id;
    insert into public.focus_user_achievements(user_id, achievement_code)
      select v_member.user_id, a.code from public.focus_achievements a
      where a.threshold_points <= v_points on conflict do nothing;
  end loop;
  return new;
end $$;

drop trigger if exists focus_progress_after_session on public.focus_sessions;
create trigger focus_progress_after_session after update of status on public.focus_sessions for each row execute function public.refresh_focus_progress();

create or replace function public.get_focus_analytics(p_period text default 'week')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_start timestamptz;
  v_total bigint;
  v_success integer;
  v_withered integer;
  v_points integer;
  v_level integer;
  v_branch text;
  v_daily jsonb;
begin
  if auth.uid() is null then raise exception 'login required' using errcode = '42501'; end if;
  v_start := case when lower(p_period) = 'month' then date_trunc('month', now()) else date_trunc('week', now()) end;
  select coalesce(sum(case when s.status = 'completed' then s.duration_seconds else 0 end),0),
         count(*) filter (where s.status = 'completed'), count(*) filter (where s.status = 'withered')
    into v_total, v_success, v_withered
    from public.focus_sessions s join public.focus_session_members sm on sm.session_id = s.id
   where sm.user_id = auth.uid() and s.status in ('completed','withered') and s.created_at >= v_start;
  select coalesce(points,0), coalesce(level,1), coalesce(tree_branch,'seed') into v_points, v_level, v_branch from public.focus_user_stats where user_id = auth.uid();
  select coalesce(jsonb_agg(jsonb_build_object('day', day, 'minutes', minutes) order by day),'[]'::jsonb) into v_daily
    from (select to_char(s.created_at at time zone 'UTC','YYYY-MM-DD') as day, floor(sum(case when s.status = 'completed' then s.duration_seconds else 0 end) / 60)::integer as minutes
            from public.focus_sessions s join public.focus_session_members sm on sm.session_id = s.id
           where sm.user_id = auth.uid() and s.status in ('completed','withered') and s.created_at >= v_start
           group by 1) d;
  return jsonb_build_object('period', case when lower(p_period) = 'month' then 'month' else 'week' end, 'from', v_start, 'total_focus_seconds', v_total, 'successful_sessions', v_success, 'withered_sessions', v_withered, 'success_rate', case when v_success + v_withered = 0 then 0 else round(v_success::numeric * 100 / (v_success + v_withered), 1) end, 'points', coalesce(v_points,0), 'level', coalesce(v_level,1), 'tree_branch', coalesce(v_branch,'seed'), 'daily', v_daily);
end $$;

revoke all on public.focus_user_stats, public.focus_achievements, public.focus_user_achievements from anon, authenticated;
grant select on public.focus_user_stats, public.focus_achievements, public.focus_user_achievements to authenticated;
grant execute on function public.get_focus_analytics(text) to authenticated;
alter table public.focus_user_stats enable row level security;
alter table public.focus_achievements enable row level security;
alter table public.focus_user_achievements enable row level security;
create policy focus_stats_select on public.focus_user_stats for select to authenticated using (user_id = auth.uid());
create policy focus_achievements_select on public.focus_achievements for select to authenticated using (true);
create policy focus_user_achievements_select on public.focus_user_achievements for select to authenticated using (user_id = auth.uid());
