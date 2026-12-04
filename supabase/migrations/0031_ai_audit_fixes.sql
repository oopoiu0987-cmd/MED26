-- AI audit: additive/replace-only. Existing questions, jobs, reviews and quota history are untouched.
begin;

create or replace function public.get_ai_question_context(p_question uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous','false')='true' then
  raise exception 'unauthorized' using errcode='42501';
 end if;
 if not public.question_available(p_question) then raise exception 'question unavailable' using errcode='42501'; end if;
 -- Use exactly the same anti-cheating rule as check_answer/answer_feedback.
 if not public.answer_available(p_question) then raise exception 'answer blocked: exam open' using errcode='42501'; end if;
 select jsonb_build_object('id',q.id,'body',q.body,'choices',q.choices,'correct_index',q.correct_index,'explanation',coalesce(q.explanation,''))
 into result from public.questions q
 join public.question_banks b on b.id=q.bank_id and b.is_published
 join public.lessons l on l.id=b.lesson_id and l.is_published
 join public.subjects s on s.id=l.subject_id and s.is_published
 where q.id=p_question and q.archived_at is null;
 if result is null then raise exception 'question unavailable' using errcode='42501'; end if;
 return result;
end $$;
revoke all on function public.get_ai_question_context(uuid) from public,anon;
grant execute on function public.get_ai_question_context(uuid) to authenticated;

-- Explanations previously had no app-side quota at all. Share the existing configured
-- project-wide free-tier call budget and gap with PDF imports, without increasing either.
create function public.ai_explain_claim() returns void
language plpgsql security definer set search_path='' as $$
declare s public.ai_import_settings; v_delay integer;
begin
 if auth.uid() is null or coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous','false')='true' then
  raise exception 'unauthorized' using errcode='42501';
 end if;
 perform pg_advisory_xact_lock(700026);
 select * into s from public.ai_import_settings where id;
 if not found then raise exception 'server_configuration'; end if;
 select greatest(0,ceil(extract(epoch from max(created_at)+make_interval(secs=>s.call_gap_seconds)-now())))::integer
 into v_delay from public.ai_import_calls;
 if v_delay>0 then raise exception 'rate_limit' using detail=v_delay::text; end if;
 if (select count(*) from public.ai_import_calls where created_at>=date_trunc('day',now()))>=s.calls_per_day then
  raise exception 'daily_call_limit';
 end if;
 insert into public.ai_import_calls(user_id) values(auth.uid());
end $$;
revoke all on function public.ai_explain_claim() from public,anon;
grant execute on function public.ai_explain_claim() to authenticated;

create or replace function public.ai_import_claim_v2(p_user uuid,p_job uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare j public.ai_import_jobs; b public.ai_import_batches; s public.ai_import_settings;
 v_lease uuid:=gen_random_uuid(); v_part integer:=0; v_start integer; v_end integer; v_count integer; v_delay integer;
begin
 perform pg_advisory_xact_lock(700026);
 select * into j from public.ai_import_jobs where id=p_job and user_id=p_user for update;
 if not found then raise exception 'not_found'; end if;
 if not exists(select 1 from public.profiles where id=p_user and role in ('owner','admin')) then raise exception 'forbidden'; end if;
 if j.status<>'pending' then raise exception 'not_pending'; end if;
 if j.lease_until>now() then raise exception 'batch_busy'; end if;
 insert into public.ai_import_batches(job_id,batch_index) values(j.id,j.next_batch) on conflict do nothing;
 select * into b from public.ai_import_batches where job_id=j.id and batch_index=j.next_batch for update;
 if b.attempts>=3 then raise exception 'retry_limit'; end if;
 v_start:=j.next_batch*2+1; v_end:=least(v_start+1,j.covered_pages);
 v_count:=j.requested_count/j.total_batches+case when j.next_batch<j.requested_count%j.total_batches then 1 else 0 end;
 if b.adaptive then
  v_part:=case when b.parts ? '0' then 1 else 0 end;
  v_count:=v_count/(v_end-v_start+1)+case when v_part<v_count%(v_end-v_start+1) then 1 else 0 end;
  v_start:=v_start+v_part; v_end:=v_start;
 end if;
 -- Zero-allocation checkpoints call no provider: daily quotas/gaps must not block them.
 if j.mode='extract' or v_count>0 then
  select * into s from public.ai_import_settings where id;
  if not found then raise exception 'server_configuration'; end if;
  select greatest(0,ceil(extract(epoch from greatest(b.not_before,
   (select max(created_at)+make_interval(secs=>s.call_gap_seconds) from public.ai_import_calls))-now())))::integer into v_delay;
  if v_delay>0 then raise exception 'rate_limit' using detail=v_delay::text; end if;
  if (select count(*) from public.ai_import_calls where created_at>=date_trunc('day',now()))>=s.calls_per_day then raise exception 'daily_call_limit'; end if;
  insert into public.ai_import_calls(user_id) values(p_user);
  update public.ai_import_batches set attempts=attempts+1 where job_id=j.id and batch_index=j.next_batch;
 end if;
 -- The handler's deadline is 125 seconds; a 100-second lease could reject a valid save.
 update public.ai_import_jobs set lease=v_lease,lease_until=now()+interval '150 seconds',error_code=null where id=j.id;
 return jsonb_build_object('lease',v_lease,'index',j.next_batch,'part',v_part,'start',v_start,'end',v_end,'count',v_count,'adaptive',b.adaptive);
end $$;
revoke all on function public.ai_import_claim_v2(uuid,uuid) from public,anon,authenticated;
grant execute on function public.ai_import_claim_v2(uuid,uuid) to service_role;

create or replace function public.ai_import_save_review(p_job uuid,p_review jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare item jsonb; field text;
begin
 if not public.is_staff() then raise exception 'forbidden' using errcode='42501'; end if;
 if jsonb_typeof(p_review) is distinct from 'array' then raise exception 'invalid_review'; end if;
 if jsonb_array_length(p_review)>1000 or octet_length(p_review::text)>5242880 then raise exception 'invalid_review'; end if;
 -- Permit incomplete drafts, but never save shapes that crash the review UI on resume.
 for item in select value from jsonb_array_elements(p_review) loop
  if jsonb_typeof(item) is distinct from 'object' then raise exception 'invalid_review'; end if;
  foreach field in array array['body','explanation','highYield','warning','answerEvidence'] loop
   if jsonb_typeof(item->field) is distinct from 'string' then raise exception 'invalid_review'; end if;
  end loop;
  if char_length(item->>'body')>5000 or char_length(item->>'explanation')>2500 or
   char_length(item->>'highYield')>500 or char_length(item->>'warning')>500 or char_length(item->>'answerEvidence')>500 then raise exception 'invalid_review'; end if;
  if jsonb_typeof(item->'choices') is distinct from 'array' or jsonb_typeof(item->'distractors') is distinct from 'array' then raise exception 'invalid_review'; end if;
  if jsonb_array_length(item->'choices')>10 or jsonb_array_length(item->'choices')<>jsonb_array_length(item->'distractors') then raise exception 'invalid_review'; end if;
  if exists(select 1 from jsonb_array_elements(item->'choices') c where jsonb_typeof(c) is distinct from 'string' or char_length(c#>>'{}')>1000) or
   exists(select 1 from jsonb_array_elements(item->'distractors') c where jsonb_typeof(c) is distinct from 'string' or char_length(c#>>'{}')>500) then raise exception 'invalid_review'; end if;
  foreach field in array array['selected','reviewed','imageDependent'] loop
   if jsonb_typeof(item->field) is distinct from 'boolean' then raise exception 'invalid_review'; end if;
  end loop;
  if jsonb_typeof(item->'sourcePage') is distinct from 'number' or (item->>'sourcePage') !~ '^([1-9][0-9]?|100)$' then raise exception 'invalid_review'; end if;
  if not (item ? 'correctIndex') or (jsonb_typeof(item->'correctIndex') is distinct from 'null' and
   (jsonb_typeof(item->'correctIndex') is distinct from 'number' or (item->>'correctIndex') !~ '^[0-9]$')) then raise exception 'invalid_review'; end if;
 end loop;
 update public.ai_import_jobs set review=p_review where id=p_job and user_id=auth.uid() and status='complete';
 if not found then raise exception 'not_found'; end if;
end $$;
revoke all on function public.ai_import_save_review(uuid,jsonb) from public,anon;
grant execute on function public.ai_import_save_review(uuid,jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
