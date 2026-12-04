-- MED26 · 0032 · Quiz audit fixes. No rows, tables, attempts or progress are deleted.
begin;

-- Validate the guest payload before scoring: malformed JSON and out-of-range choices
-- previously reached the result builder, producing invalid reports or cast errors.
create or replace function public.score_guest_exam(p_question_ids uuid[], p_answers jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_n integer := coalesce(cardinality(p_question_ids), 0);
  v_answers jsonb := coalesce(p_answers, '{}'::jsonb);
  v_key text;
  v_value jsonb;
  v_choices integer;
begin
  if v_n = 0 or v_n > 1000 then
    raise exception 'between 1 and 1000 questions are required' using errcode = 'P0001';
  end if;
  if (select count(*) from public.questions q where q.id = any(p_question_ids) and public.answer_available(q.id)) <> v_n then
    raise exception 'questions not available' using errcode = 'P0002';
  end if;
  if jsonb_typeof(v_answers) <> 'object' then
    raise exception 'invalid guest answers' using errcode = 'P0001';
  end if;
  for v_key, v_value in select key, value from jsonb_each(v_answers) loop
    select jsonb_array_length(q.choices) into v_choices
      from public.questions q where q.id = any(p_question_ids) and q.id::text = v_key;
    if v_choices is null or jsonb_typeof(v_value) <> 'number' then
      raise exception 'invalid guest answers' using errcode = 'P0001';
    end if;
    -- Choices are 0..9. Checking shape before casting also rejects overflow and fractions.
    if v_value::text !~ '^[0-9]$' then
      raise exception 'invalid guest answers' using errcode = 'P0001';
    end if;
    if (v_value::text)::integer >= v_choices then
      raise exception 'invalid guest answers' using errcode = 'P0001';
    end if;
  end loop;
  return public._build_result(p_question_ids, v_answers);
end $$;

-- Flags obey the same ownership, question membership and server-clock grace as answers.
create or replace function public.flag_exam_question(p_attempt uuid, p_question uuid, p_flag boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.quiz_attempts;
begin
  if p_flag is null then raise exception 'invalid flag' using errcode = 'P0001'; end if;
  select * into a from public.quiz_attempts
   where id = p_attempt and user_id = auth.uid() and status = 'in_progress' for update;
  if not found or not coalesce(p_question = any(a.question_ids), false) then
    raise exception 'attempt unavailable' using errcode = '42501';
  end if;
  if a.time_limit_seconds > 0 and now() > a.started_at + make_interval(secs => a.time_limit_seconds + 60) then
    raise exception 'time is up' using errcode = 'P0001';
  end if;
  update public.quiz_attempts
     set flags = case when p_flag then array_append(array_remove(flags,p_question),p_question) else array_remove(flags,p_question) end
   where id = p_attempt;
end $$;

-- Validate and finalize under one row lock. An abandon/restart cannot race between
-- the abandoned check and finalization and return a report for a closed attempt.
create or replace function public.finish_exam(p_attempt_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.quiz_attempts; v jsonb;
begin
  select * into a from public.quiz_attempts where id = p_attempt_id for update;
  if not found or a.user_id is distinct from auth.uid() then
    raise exception 'attempt not found' using errcode = 'P0002';
  end if;
  if a.abandoned then raise exception 'exam was abandoned'; end if;
  if exists(select 1 from unnest(a.question_ids) x where not public.question_available(x)) then
    raise exception 'exam content unavailable' using errcode = '42501';
  end if;
  perform public._finalize_attempt(p_attempt_id);
  select * into a from public.quiz_attempts where id = p_attempt_id;
  v := public._build_result(a.question_ids, a.answers);
  return v || jsonb_build_object('attempt_id', a.id, 'status', a.status);
end $$;

revoke all on function public.score_guest_exam(uuid[],jsonb) from public;
revoke all on function public.flag_exam_question(uuid,uuid,boolean), public.finish_exam(uuid) from public,anon;
grant execute on function public.score_guest_exam(uuid[],jsonb) to anon,authenticated;
grant execute on function public.flag_exam_question(uuid,uuid,boolean), public.finish_exam(uuid) to authenticated;
commit;
