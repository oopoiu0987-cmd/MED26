-- MED26 · 0005 · Quiz engine: protected answers, server-side checking and scoring
-- Additive. Existing rows, the owner account, and replace_bank_questions are unchanged.

-- =====================================================================
-- 1. Protect answers on questions (column-level privileges)
--    correct_index and explanation can no longer be read by guests or students
--    through any table query. Only the RPCs below return them.
-- =====================================================================
revoke all on public.questions from anon, authenticated;
grant select (id, bank_id, position, body, choices, created_at, updated_at) on public.questions to anon, authenticated;
grant update (position) on public.questions to authenticated;   -- reordering only (admin)
grant delete on public.questions to authenticated;               -- RLS limits this to staff

-- =====================================================================
-- 2. Lock down progress and attempts: clients may read, and reset their own progress.
--    Writes happen only inside the security-definer functions, so students cannot
--    forge is_correct or scores.
-- =====================================================================
revoke all on public.progress from anon, authenticated;
grant select, delete on public.progress to authenticated;
drop policy if exists progress_own on public.progress;
create policy progress_select_own on public.progress for select to authenticated
  using (user_id = (select auth.uid()));
create policy progress_delete_own on public.progress for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.quiz_attempts from anon, authenticated;
grant select on public.quiz_attempts to authenticated;
drop policy if exists quiz_attempts_own on public.quiz_attempts;
create policy quiz_attempts_select_own on public.quiz_attempts for select to authenticated
  using (user_id = (select auth.uid()));

-- Exam state: saved server-side so a reload resumes the same attempt.
alter table public.quiz_attempts add column if not exists status text not null default 'submitted'
  check (status in ('in_progress', 'submitted'));
alter table public.quiz_attempts add column if not exists answers jsonb not null default '{}'::jsonb;
alter table public.quiz_attempts add column if not exists question_ids uuid[] not null default '{}';
alter table public.quiz_attempts add column if not exists time_limit_seconds integer not null default 0
  check (time_limit_seconds >= 0);
create unique index if not exists quiz_attempts_one_open_exam
  on public.quiz_attempts (user_id, bank_id) where status = 'in_progress';

-- =====================================================================
-- 3. Staff RPCs for question editing (answers travel only to staff)
-- =====================================================================
create or replace function public.validate_question_payload(
  p_body text, p_choices jsonb, p_correct integer, p_explanation text
) returns void language plpgsql stable set search_path = '' as $$
begin
  if p_body is null or char_length(btrim(p_body)) not between 1 and 5000 then
    raise exception 'invalid body' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_choices) is distinct from 'array' or jsonb_array_length(p_choices) not between 2 and 10 then
    raise exception 'must have 2 to 10 choices' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_choices) c
    where jsonb_typeof(c) is distinct from 'string' or char_length(btrim(c #>> '{}')) not between 1 and 1000
  ) then
    raise exception 'invalid choice' using errcode = 'P0001';
  end if;
  if p_correct is null or p_correct < 0 or p_correct >= jsonb_array_length(p_choices) then
    raise exception 'correct index out of range' using errcode = 'P0001';
  end if;
  if char_length(coalesce(p_explanation, '')) > 5000 then
    raise exception 'explanation too long' using errcode = 'P0001';
  end if;
end $$;

create or replace function public.staff_save_question(
  p_bank_id uuid,
  p_question_id uuid,
  p_body text,
  p_choices jsonb,
  p_correct_index integer,
  p_explanation text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_choices jsonb;
begin
  if not public.is_staff() then
    raise exception 'only staff can edit questions' using errcode = '42501';
  end if;
  perform public.validate_question_payload(p_body, p_choices, p_correct_index, p_explanation);

  v_choices := (select jsonb_agg(btrim(c #>> '{}') order by o)
                from jsonb_array_elements(p_choices) with ordinality as t(c, o));

  if p_question_id is null then
    insert into public.questions (bank_id, position, body, choices, correct_index, explanation)
    values (
      p_bank_id,
      coalesce((select max(position) + 1 from public.questions where bank_id = p_bank_id), 0),
      btrim(p_body), v_choices, p_correct_index, nullif(btrim(coalesce(p_explanation, '')), '')
    )
    returning id into v_id;
  else
    update public.questions
       set body = btrim(p_body),
           choices = v_choices,
           correct_index = p_correct_index,
           explanation = nullif(btrim(coalesce(p_explanation, '')), '')
     where id = p_question_id and bank_id = p_bank_id
    returning id into v_id;
    if v_id is null then
      raise exception 'question not found in this bank' using errcode = 'P0002';
    end if;
  end if;
  return v_id;
end $$;

create or replace function public.staff_list_questions(p_bank_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then
    raise exception 'only staff can read answers' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', q.id, 'bank_id', q.bank_id, 'position', q.position, 'body', q.body,
      'choices', q.choices, 'correct_index', q.correct_index,
      'explanation', coalesce(q.explanation, '')
    ) order by q.position, q.created_at)
    from public.questions q where q.bank_id = p_bank_id
  ), '[]'::jsonb);
end $$;

-- =====================================================================
-- 4. Scoring core (internal). Never granted to clients directly.
-- =====================================================================
create or replace function public._build_result(p_ids uuid[], p_answers jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_items jsonb;
  v_score integer;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
           'question_id', q.id,
           'position', x.ord - 1,
           'body', q.body,
           'choices', q.choices,
           'selected', case when p_answers ? q.id::text then (p_answers ->> q.id::text)::integer end,
           'correct_index', q.correct_index,
           'is_correct', coalesce((p_answers ->> q.id::text)::integer = q.correct_index, false),
           'explanation', coalesce(q.explanation, '')
         ) order by x.ord), '[]'::jsonb),
         count(*) filter (where coalesce((p_answers ->> q.id::text)::integer = q.correct_index, false))
    into v_items, v_score
    from unnest(p_ids) with ordinality as x(id, ord)
    join public.questions q on q.id = x.id;

  return jsonb_build_object(
    'score', coalesce(v_score, 0),
    'total', coalesce(array_length(p_ids, 1), 0),
    'items', v_items
  );
end $$;

create or replace function public._finalize_attempt(p_attempt_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  a public.quiz_attempts;
  v jsonb;
begin
  select * into a from public.quiz_attempts where id = p_attempt_id for update;
  if not found or a.status = 'submitted' then return; end if;

  v := public._build_result(a.question_ids, a.answers);
  update public.quiz_attempts
     set status = 'submitted',
         score = (v ->> 'score')::integer,
         total = (v ->> 'total')::integer,
         finished_at = now()
   where id = p_attempt_id;

  -- Feed answered questions into the student's progress, so review mode sees them.
  insert into public.progress (user_id, question_id, selected_index, is_correct, answered_at)
  select a.user_id, q.id, e.value::integer, e.value::integer = q.correct_index, now()
    from jsonb_each_text(a.answers) e
    join public.questions q on q.id = e.key::uuid
  on conflict (user_id, question_id) do update
    set selected_index = excluded.selected_index,
        is_correct = excluded.is_correct,
        answered_at = excluded.answered_at;
end $$;

create or replace function public._attempt_payload(p_attempt_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare a public.quiz_attempts;
begin
  select * into a from public.quiz_attempts where id = p_attempt_id;
  return jsonb_build_object(
    'attempt_id', a.id,
    'status', a.status,
    'time_limit_seconds', a.time_limit_seconds,
    'remaining_seconds', greatest(0, floor(extract(epoch from (
        a.started_at + make_interval(secs => a.time_limit_seconds) - now())))),
    'answers', a.answers,
    'questions', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', q.id, 'position', x.ord - 1, 'body', q.body, 'choices', q.choices
               ) order by x.ord)
          from unnest(a.question_ids) with ordinality as x(id, ord)
          join public.questions q on q.id = x.id
      ), '[]'::jsonb)
  );
end $$;

-- =====================================================================
-- 5. Public-facing RPCs
-- =====================================================================

-- Study mode: check one answer. Returns the correct answer and explanation,
-- and records progress for signed-in students. Guests keep progress locally.
create or replace function public.check_answer(p_question_id uuid, p_selected integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  q record;
  v_correct boolean;
begin
  select id, bank_id, choices, correct_index, explanation into q
    from public.questions where id = p_question_id;
  if not found or not public.is_bank_visible(q.bank_id) then
    raise exception 'question not found' using errcode = 'P0002';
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

-- Exam mode (signed in): start, or resume the open attempt. Server clock sets the deadline.
create or replace function public.start_exam(p_bank_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_att public.quiz_attempts;
  v_ids uuid[];
  v_n integer;
  v_limit integer;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  if not public.is_bank_visible(p_bank_id) then
    raise exception 'bank not found' using errcode = 'P0002';
  end if;

  select * into v_att from public.quiz_attempts
   where user_id = v_uid and bank_id = p_bank_id and mode = 'exam' and status = 'in_progress'
   for update;
  if found then
    if now() <= v_att.started_at + make_interval(secs => v_att.time_limit_seconds + 60) then
      return public._attempt_payload(v_att.id);
    end if;
    -- Expired: score the answers that were saved in time, then start a new attempt.
    perform public._finalize_attempt(v_att.id);
  end if;

  select array_agg(id order by position, created_at) into v_ids
    from public.questions where bank_id = p_bank_id;
  v_n := coalesce(array_length(v_ids, 1), 0);
  if v_n = 0 then
    raise exception 'bank has no questions' using errcode = 'P0001';
  end if;
  v_limit := least(greatest(v_n * 60, 60), 14400);  -- one minute per question, capped at 4 hours

  insert into public.quiz_attempts
    (user_id, bank_id, mode, score, total, status, answers, question_ids, time_limit_seconds, started_at)
  values (v_uid, p_bank_id, 'exam', 0, v_n, 'in_progress', '{}'::jsonb, v_ids, v_limit, now())
  returning id into v_id;

  return public._attempt_payload(v_id);
end $$;

create or replace function public.save_exam_answer(p_attempt_id uuid, p_question_id uuid, p_selected integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  a public.quiz_attempts;
  v_n integer;
begin
  select * into a from public.quiz_attempts
   where id = p_attempt_id and user_id = auth.uid() for update;
  if not found then
    raise exception 'attempt not found' using errcode = 'P0002';
  end if;
  if a.status <> 'in_progress' then
    raise exception 'attempt is closed' using errcode = 'P0001';
  end if;
  if now() > a.started_at + make_interval(secs => a.time_limit_seconds + 60) then
    raise exception 'time is up' using errcode = 'P0001';
  end if;
  if not (p_question_id = any(a.question_ids)) then
    raise exception 'question not in this exam' using errcode = 'P0001';
  end if;
  select jsonb_array_length(choices) into v_n from public.questions where id = p_question_id;
  if p_selected is null or v_n is null or p_selected < 0 or p_selected >= v_n then
    raise exception 'invalid choice' using errcode = 'P0001';
  end if;

  update public.quiz_attempts
     set answers = answers || jsonb_build_object(p_question_id::text, p_selected)
   where id = p_attempt_id;
end $$;

-- Exam mode (signed in): submit and score on the server. Returns the full result.
create or replace function public.finish_exam(p_attempt_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a public.quiz_attempts;
  v jsonb;
begin
  select * into a from public.quiz_attempts where id = p_attempt_id;
  if not found or a.user_id is distinct from auth.uid() then
    raise exception 'attempt not found' using errcode = 'P0002';
  end if;
  perform public._finalize_attempt(p_attempt_id);
  select * into a from public.quiz_attempts where id = p_attempt_id;
  v := public._build_result(a.question_ids, a.answers);
  return v || jsonb_build_object('attempt_id', a.id, 'status', a.status);
end $$;

-- Exam mode (guests): score a list of questions with the answers given. Nothing is stored.
create or replace function public.score_guest_exam(p_question_ids uuid[], p_answers jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_n integer := coalesce(array_length(p_question_ids, 1), 0);
begin
  if v_n = 0 or v_n > 1000 then
    raise exception 'between 1 and 1000 questions are required' using errcode = 'P0001';
  end if;
  if (
    select count(*) from public.questions q
     where q.id = any(p_question_ids) and public.is_bank_visible(q.bank_id)
  ) <> v_n then
    raise exception 'questions not available' using errcode = 'P0002';
  end if;
  return public._build_result(p_question_ids, coalesce(p_answers, '{}'::jsonb));
end $$;

-- Deep Dive (signed in): every question with its answer and explanation, in order.
create or replace function public.get_deep_dive(p_bank_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_ids uuid[];
begin
  if auth.uid() is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  if not public.is_bank_visible(p_bank_id) then
    raise exception 'bank not found' using errcode = 'P0002';
  end if;
  select array_agg(id order by position, created_at) into v_ids
    from public.questions where bank_id = p_bank_id;
  return public._build_result(coalesce(v_ids, '{}'::uuid[]), '{}'::jsonb);
end $$;

-- =====================================================================
-- 6. Function privileges
-- =====================================================================
revoke execute on function public.validate_question_payload(text, jsonb, integer, text) from public, anon, authenticated;
revoke execute on function public.staff_save_question(uuid, uuid, text, jsonb, integer, text) from public, anon;
revoke execute on function public.staff_list_questions(uuid) from public, anon;
revoke execute on function public._build_result(uuid[], jsonb) from public, anon, authenticated;
revoke execute on function public._finalize_attempt(uuid) from public, anon, authenticated;
revoke execute on function public._attempt_payload(uuid) from public, anon, authenticated;
revoke execute on function public.check_answer(uuid, integer) from public;
revoke execute on function public.start_exam(uuid) from public, anon;
revoke execute on function public.save_exam_answer(uuid, uuid, integer) from public, anon;
revoke execute on function public.finish_exam(uuid) from public, anon;
revoke execute on function public.score_guest_exam(uuid[], jsonb) from public;
revoke execute on function public.get_deep_dive(uuid) from public, anon;

grant execute on function public.staff_save_question(uuid, uuid, text, jsonb, integer, text) to authenticated;
grant execute on function public.staff_list_questions(uuid) to authenticated;
grant execute on function public.check_answer(uuid, integer) to anon, authenticated;
grant execute on function public.start_exam(uuid) to authenticated;
grant execute on function public.save_exam_answer(uuid, uuid, integer) to authenticated;
grant execute on function public.finish_exam(uuid) to authenticated;
grant execute on function public.score_guest_exam(uuid[], jsonb) to anon, authenticated;
grant execute on function public.get_deep_dive(uuid) to authenticated;
