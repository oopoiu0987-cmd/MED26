-- MED26 · 0010 · Review fix: an exam that has already ended must not block answers.
-- Additive: replaces one function body. No data, grants or policies change.
-- Cause: answer_available() blocked any question that appeared in an in_progress attempt,
-- but never checked the deadline. A student who closed an exam tab kept the attempt
-- in_progress forever, so those questions returned "question not found" in review and study.
-- Untimed exams (time_limit_seconds = 0) stay open until submitted.
-- An open, unexpired exam still blocks answers (anti-cheating), using the same grace window
-- as save_exam_answer and start_exam.
create or replace function public.answer_available(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
 select public.question_available(p_id) and not exists(
  select 1 from public.quiz_attempts a
   where a.user_id = auth.uid()
     and a.status = 'in_progress'
     and p_id = any(a.question_ids)
     and (a.time_limit_seconds = 0 or now() <= a.started_at + make_interval(secs => a.time_limit_seconds + 60))
 );
$$;
