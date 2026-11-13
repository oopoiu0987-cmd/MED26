-- MED26 · 0011 · Restarts, attempt history, and clearer exam errors.
-- Additive: replaces three functions and adds two. No table, row, grant or policy is removed.
-- Attempts are never deleted. A restart marks the open attempt as abandoned, then starts a new one.

-- 1. Answer errors. "not found" (P0002) means the question does not exist or is unpublished.
--    An answer blocked by an open exam uses 42501 (access denied) with a stable message.
create or replace function public.check_answer(p_question_id uuid, p_selected integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  q record;
  v_correct boolean;
begin
  select id, bank_id, choices, correct_index, explanation into q
    from public.questions where id = p_question_id;
  if not found or not public.question_available(p_question_id) then
    raise exception 'question not found' using errcode = 'P0002';
  end if;
  if not public.answer_available(p_question_id) then
    raise exception 'answer blocked: exam open' using errcode = '42501';
  end if;
  if p_selected is null or p_selected < 0 or p_selected >= jsonb_array_length(q.choices) then
    raise exception 'invalid choice' using errcode = 'P0001';
  end if;

  v_correct := p_selected = q.correct_index;
  if auth.uid() is not null then
    insert into public.progress (user_id, question_id, selected_index, is_correct, answered_at)
    values (auth.uid(), q.id, p_selected, v_correct, now())
    on conflict (user_id, question_id) do update
      set selected_index = excluded.selected_index,
          is_correct = excluded.is_correct,
          answered_at = excluded.answered_at;
  end if;

  return jsonb_build_object(
    'is_correct', v_correct,
    'correct_index', q.correct_index,
    'explanation', coalesce(q.explanation, '')
  );
end $$;

create or replace function public.answer_feedback(p_question_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  q record;
  v_correct boolean;
  p_selected integer;
begin
  select id, bank_id, choices, correct_index, explanation into q
    from public.questions where id = p_question_id;
  if not found or not public.question_available(p_question_id) then
    raise exception 'question not found' using errcode = 'P0002';
  end if;
  if not public.answer_available(p_question_id) then
    raise exception 'answer blocked: exam open' using errcode = '42501';
  end if;
  select selected_index into p_selected from public.progress where user_id=auth.uid() and question_id=p_question_id;
  if p_selected is null or p_selected < 0 or p_selected >= jsonb_array_length(q.choices) then
    raise exception 'invalid choice' using errcode = 'P0001';
  end if;

  v_correct := p_selected = q.correct_index;
  return jsonb_build_object(
    'is_correct', v_correct,
    'correct_index', q.correct_index,
    'explanation', coalesce(q.explanation, '')
  );
end $$;

-- 2. Resume only the open attempt for THIS bank. Before, any open exam (in any bank) could be resumed.
create or replace function public.start_custom_exam(p_bank_ids uuid[],p_count integer default 50,p_seconds integer default 0,p_random boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  p_bank_id uuid:=p_bank_ids[1];
  v_att public.quiz_attempts;
  v_ids uuid[];
  v_n integer;
  v_limit integer;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_bank_ids),0) not between 1 and 100 or p_count is null or p_count not between 1 and 1000 or p_seconds is null or p_seconds not between 0 and 14400 then raise exception 'invalid exam options'; end if;
  if exists(select 1 from unnest(p_bank_ids) x where not public.is_bank_visible(x)) then
    raise exception 'bank not found' using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text,0));
  select * into v_att from public.quiz_attempts
   where user_id = v_uid and mode = 'exam' and status = 'in_progress' and bank_id = p_bank_id
   order by started_at desc limit 1 for update;
  if found then
    if v_att.time_limit_seconds=0 or now() <= v_att.started_at + make_interval(secs => v_att.time_limit_seconds + 60) then
      if exists(select 1 from unnest(v_att.question_ids) x where not public.question_available(x)) then raise exception 'open exam content unavailable'; end if;
      return public._attempt_payload(v_att.id);
    end if;
    -- Expired: score the answers that were saved in time, then start a new attempt.
    perform public._finalize_attempt(v_att.id);
  end if;

  select array_agg(id order by ord) into v_ids from (
   select id,row_number() over(order by case when p_random then random() else 0 end,bank_id,position,created_at) ord
   from public.questions where bank_id=any(p_bank_ids) and archived_at is null
   order by ord limit p_count
  ) chosen;
  v_n := coalesce(array_length(v_ids, 1), 0);
  if v_n = 0 then
    raise exception 'bank has no questions' using errcode = 'P0001';
  end if;
  v_limit := p_seconds;

  insert into public.quiz_attempts
    (user_id, bank_id, mode, score, total, status, answers, question_ids, time_limit_seconds, started_at)
  values (v_uid, p_bank_id, 'exam', 0, v_n, 'in_progress', '{}'::jsonb, v_ids, v_limit, now())
  returning id into v_id;

  return public._attempt_payload(v_id);
end $$;

-- 3. Restart support. Closes the open attempt for this bank and keeps it in history.
create function public.abandon_open_exam(p_bank_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if auth.uid() is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
  update public.quiz_attempts
     set status = 'submitted', abandoned = true, finished_at = now()
   where user_id = auth.uid() and bank_id = p_bank_id and mode = 'exam' and status = 'in_progress';
  get diagnostics n = row_count;
  return n;
end $$;

-- 4. Attempt history for one bank: open attempt, attempt list, and stats.
--    Stats count only completed attempts. Abandoned attempts are listed but do not affect scores.
create function public.exam_status(p_bank_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_open jsonb;
  v_list jsonb;
  v_count integer;
  v_done integer;
  v_latest jsonb;
  v_best jsonb;
begin
  if v_uid is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  if not public.is_bank_visible(p_bank_id) then
    raise exception 'bank not found' using errcode = 'P0002';
  end if;

  select jsonb_build_object(
           'attempt_id', a.id,
           'started_at', a.started_at,
           'time_limit_seconds', a.time_limit_seconds,
           'remaining_seconds', case when a.time_limit_seconds = 0 then null else
              greatest(0, floor(extract(epoch from (a.started_at + make_interval(secs => a.time_limit_seconds) - now())))) end,
           'answered', (select count(*) from jsonb_object_keys(a.answers)),
           'total', a.total)
    into v_open
    from public.quiz_attempts a
   where a.user_id = v_uid and a.bank_id = p_bank_id and a.mode = 'exam' and a.status = 'in_progress'
   order by a.started_at desc limit 1;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.started_at desc), '[]'::jsonb) into v_list from (
    select a.id, a.status, a.score, a.total, a.started_at, a.finished_at, a.abandoned
      from public.quiz_attempts a
     where a.user_id = v_uid and a.bank_id = p_bank_id and a.mode = 'exam'
     order by a.started_at desc limit 100
  ) x;

  select count(*), count(*) filter (where status = 'submitted' and not abandoned)
    into v_count, v_done
    from public.quiz_attempts a
   where a.user_id = v_uid and a.bank_id = p_bank_id and a.mode = 'exam';

  select jsonb_build_object('score', score, 'total', total) into v_latest
    from public.quiz_attempts a
   where a.user_id = v_uid and a.bank_id = p_bank_id and a.mode = 'exam' and a.status = 'submitted' and not a.abandoned
   order by a.started_at desc limit 1;

  select jsonb_build_object('score', score, 'total', total) into v_best
    from public.quiz_attempts a
   where a.user_id = v_uid and a.bank_id = p_bank_id and a.mode = 'exam' and a.status = 'submitted' and not a.abandoned
   order by (a.score::numeric / nullif(a.total, 0)) desc nulls last, a.started_at desc limit 1;

  return jsonb_build_object(
    'open', v_open,
    'attempts', v_list,
    'stats', jsonb_build_object(
      'attempt_count', coalesce(v_count, 0),
      'completed_count', coalesce(v_done, 0),
      'latest', v_latest,
      'best', v_best
    )
  );
end $$;

revoke all on function public.exam_status(uuid) from public, anon;
revoke all on function public.abandon_open_exam(uuid) from public, anon;
grant execute on function public.exam_status(uuid) to authenticated;
grant execute on function public.abandon_open_exam(uuid) to authenticated;
