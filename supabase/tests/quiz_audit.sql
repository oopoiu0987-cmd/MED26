-- Disposable database only. Fixtures and all changes roll back.
begin;
insert into auth.users(id,email) values
 ('b3200000-0000-0000-0000-000000000001','quiz-audit-student@example.test'),
 ('b3200000-0000-0000-0000-000000000002','quiz-audit-other@example.test');
insert into public.subjects(id,title,is_published) values ('b3200000-0000-0000-0000-000000000010','Quiz audit',true);
insert into public.lessons(id,subject_id,title,is_published) values ('b3200000-0000-0000-0000-000000000020','b3200000-0000-0000-0000-000000000010','Quiz audit',true);
insert into public.question_banks(id,lesson_id,title,is_published) values ('b3200000-0000-0000-0000-000000000030','b3200000-0000-0000-0000-000000000020','Quiz audit',true);
insert into public.questions(id,bank_id,position,body,choices,correct_index,explanation) values
 ('b3200000-0000-0000-0000-000000000040','b3200000-0000-0000-0000-000000000030',0,'Question A','["A","B"]',0,'Protected explanation'),
 ('b3200000-0000-0000-0000-000000000041','b3200000-0000-0000-0000-000000000030',1,'Question B','["A","B"]',1,'Protected explanation');

set local role anon;
do $$ declare value jsonb; result jsonb;
begin
 result := public.score_guest_exam(array['b3200000-0000-0000-0000-000000000040'::uuid],'{"b3200000-0000-0000-0000-000000000040":0}');
 assert (result->>'score')::integer=1, 'valid guest answer changed';
 -- Previously arbitrary shapes and indexes reached _build_result (or leaked cast errors).
 foreach value in array array[
   '[]'::jsonb, '"string"'::jsonb, '1'::jsonb,
   '{"b3200000-0000-0000-0000-000000000040":99}'::jsonb,
   '{"b3200000-0000-0000-0000-000000000040":-1}'::jsonb,
   '{"b3200000-0000-0000-0000-000000000040":0.5}'::jsonb,
   '{"b3200000-0000-0000-0000-000000000040":"0"}'::jsonb,
   '{"b3200000-0000-0000-0000-000000000040":null}'::jsonb,
   '{"b3200000-0000-0000-0000-000000000041":1}'::jsonb
 ] loop
  begin
   perform public.score_guest_exam(array['b3200000-0000-0000-0000-000000000040'::uuid],value);
   raise exception 'invalid guest answers accepted: %',value using errcode='XX000';
  exception when raise_exception then
   assert SQLERRM='invalid guest answers', 'unexpected guest validation error';
  end;
 end loop;
 assert (public.score_guest_exam(array['b3200000-0000-0000-0000-000000000040'::uuid],null)->>'score')::integer=0, 'null answers should mean skipped';
end $$;
reset role;

select set_config('request.jwt.claim.sub','b3200000-0000-0000-0000-000000000001',true);
set local role authenticated;
do $$ declare s jsonb; aid uuid; result jsonb; events bigint;
begin
 s := public.start_custom_exam(array['b3200000-0000-0000-0000-000000000030'::uuid],2,60,false);
 aid := (s->>'attempt_id')::uuid;
 assert not (s->'questions'->0 ? 'correct_index') and not (s->'questions'->0 ? 'explanation'), 'active exam payload leaks answers';
 begin
  perform public.score_guest_exam(array['b3200000-0000-0000-0000-000000000040'::uuid],'{}');
  raise exception 'guest scorer bypassed active exam' using errcode='XX000';
 exception when no_data_found then null;
 end;
 begin
  perform public.flag_exam_question(aid,'b3200000-0000-0000-0000-000000000040',null);
  raise exception 'null flag accepted' using errcode='XX000';
 exception when raise_exception then assert SQLERRM='invalid flag', 'unexpected flag validation error';
 end;
 perform public.flag_exam_question(aid,'b3200000-0000-0000-0000-000000000040',true);
 perform public.flag_exam_question(aid,'b3200000-0000-0000-0000-000000000040',true);
 assert cardinality((select flags from public.quiz_attempts where id=aid))=1, 'duplicate flags';
 perform public.save_exam_answer(aid,'b3200000-0000-0000-0000-000000000040',0);
 result := public.finish_exam(aid);
 assert (result->>'score')::integer=1 and (result->>'total')::integer=2, 'submission scoring changed';
 select count(*) into events from public.learning_events;
 perform public.finish_exam(aid);
 assert (select count(*) from public.learning_events)=events, 'submission replay duplicated progress';
 assert exists(select 1 from public.quiz_attempts where id=aid and status='submitted'), 'attempt history deleted';
 s := public.start_custom_exam(array['b3200000-0000-0000-0000-000000000030'::uuid],2,60,false);
end $$;
reset role;
update public.quiz_attempts set started_at=now()-interval '5 minutes' where user_id='b3200000-0000-0000-0000-000000000001' and status='in_progress';
set local role authenticated;
do $$ declare aid uuid;
begin
 select id into aid from public.quiz_attempts where status='in_progress';
 begin
  perform public.flag_exam_question(aid,'b3200000-0000-0000-0000-000000000040',true);
  raise exception 'expired exam flag accepted' using errcode='XX000';
 exception when raise_exception then assert SQLERRM='time is up', 'unexpected expiry error';
 end;
end $$;
reset role;
rollback;
