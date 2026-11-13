-- Isolated fixtures only. Run after 0001–0011. Never run against production.
begin;
insert into auth.users(id,email) values
 ('a1000000-0000-0000-0000-000000000001','rs-owner@example.test'),
 ('a1000000-0000-0000-0000-000000000003','rs-student@example.test');
update public.profiles set role='owner' where id='a1000000-0000-0000-0000-000000000001';
insert into public.subjects(id,title,is_published) values ('a1000000-0000-0000-0000-000000000010','S',true);
insert into public.lessons(id,subject_id,title,is_published) values ('a1000000-0000-0000-0000-000000000020','a1000000-0000-0000-0000-000000000010','L',true);
insert into public.question_banks(id,lesson_id,title,is_published) values
 ('a1000000-0000-0000-0000-000000000030','a1000000-0000-0000-0000-000000000020','A',true),
 ('a1000000-0000-0000-0000-000000000031','a1000000-0000-0000-0000-000000000020','B',true);
insert into public.questions(id,bank_id,position,body,choices,correct_index,explanation) values
 ('a1000000-0000-0000-0000-000000000040','a1000000-0000-0000-0000-000000000030',0,'qa1','["x","y"]',0,'ea1'),
 ('a1000000-0000-0000-0000-000000000041','a1000000-0000-0000-0000-000000000030',1,'qa2','["x","y"]',1,'ea2'),
 ('a1000000-0000-0000-0000-000000000042','a1000000-0000-0000-0000-000000000031',0,'qb1','["x","y"]',0,'eb1');

-- Records each attempt's creation order, so the test can give them distinct start times.
create temp table rs_att(seq integer, id uuid);
grant all on rs_att to authenticated;

select set_config('request.jwt.claim.sub','a1000000-0000-0000-0000-000000000003',true);
set local role authenticated;

do $$ declare
  s1 jsonb; s2 jsonb; st jsonb; fin jsonb; n integer; progress_before integer; msg text;
begin
  -- Study answer recorded now; it must survive every exam restart below.
  perform public.check_answer('a1000000-0000-0000-0000-000000000040', 0);
  select count(*) into progress_before from public.progress where user_id='a1000000-0000-0000-0000-000000000003';
  assert progress_before = 1, 'study progress not recorded';

  -- Attempt 1 starts and stays open.
  s1 := public.start_exam('a1000000-0000-0000-0000-000000000030');
  insert into rs_att values (1, (s1->>'attempt_id')::uuid);
  st := public.exam_status('a1000000-0000-0000-0000-000000000030');
  assert st->'open'->>'attempt_id' = s1->>'attempt_id', 'open attempt not reported';
  assert (st->'stats'->>'attempt_count')::integer = 1, 'attempt count wrong after first start';

  -- While open, answers are blocked with an access-denied error and a clear message.
  begin
    perform public.check_answer('a1000000-0000-0000-0000-000000000040', 0);
    raise exception 'open exam answer accepted';
  exception when insufficient_privilege then
    get stacked diagnostics msg = message_text;
    assert msg = 'answer blocked: exam open', 'blocked message changed';
  end;

  -- Starting an exam in another bank must NOT resume bank A's open attempt.
  s2 := public.start_exam('a1000000-0000-0000-0000-000000000031');
  assert s2->>'attempt_id' <> s1->>'attempt_id', 'cross-bank resume: bank B returned bank A attempt';

  -- Restart bank A: the open attempt is closed and kept; a new attempt begins.
  n := public.abandon_open_exam('a1000000-0000-0000-0000-000000000030');
  assert n = 1, 'abandon did not close exactly one attempt';
  assert (select abandoned and status='submitted' from public.quiz_attempts where id=(s1->>'attempt_id')::uuid), 'abandoned attempt not preserved';
  st := public.start_exam('a1000000-0000-0000-0000-000000000030');
  insert into rs_att values (2, (st->>'attempt_id')::uuid);
  assert st->>'attempt_id' <> s1->>'attempt_id', 'restart reused the old attempt';
  assert jsonb_array_length(st->'questions') = 2, 'restart exam question set wrong';
  assert st->'answers' = '{}'::jsonb, 'restart carried old answers into the new attempt';

  -- Attempt 2 completes with one correct answer.
  perform public.save_exam_answer((st->>'attempt_id')::uuid,'a1000000-0000-0000-0000-000000000040',0);
  fin := public.finish_exam((st->>'attempt_id')::uuid);
  assert (fin->>'score')::integer = 1, 'scoring wrong after restart';

  -- Attempt 3: a retake after completion, scored lower.
  st := public.start_exam('a1000000-0000-0000-0000-000000000030');
  insert into rs_att values (3, (st->>'attempt_id')::uuid);
  fin := public.finish_exam((st->>'attempt_id')::uuid);
  assert (fin->>'score')::integer = 0, 'second retake scoring wrong';

  assert public.abandon_open_exam('a1000000-0000-0000-0000-000000000030') = 0, 'nothing open, yet a close happened';
  assert (select count(*) from public.progress where user_id='a1000000-0000-0000-0000-000000000003') >= progress_before, 'study progress lost during restarts';
end $$;

-- Give the three attempts distinct start times (creation order), as real requests would have.
reset role;
update public.quiz_attempts a set started_at = now() - make_interval(mins => 10 - r.seq)
  from rs_att r where a.id = r.id;
set local role authenticated;
select set_config('request.jwt.claim.sub','a1000000-0000-0000-0000-000000000003',true);

do $$ declare st jsonb; begin
  st := public.exam_status('a1000000-0000-0000-0000-000000000030');
  assert (st->'stats'->>'attempt_count')::integer = 3, 'attempt count should include abandoned attempts';
  assert (st->'stats'->>'completed_count')::integer = 2, 'completed count wrong (abandoned must not count)';
  assert (st->'stats'->'latest'->>'score')::integer = 0, 'latest should be the newest completed attempt';
  assert (st->'stats'->'best'->>'score')::integer = 1, 'best score lost after a lower retake';
  assert st->'open' = 'null'::jsonb, 'nothing should be open';
  assert jsonb_array_length(st->'attempts') = 3, 'history incomplete';
  assert (select count(*) from public.quiz_attempts where user_id='a1000000-0000-0000-0000-000000000003' and abandoned) = 1, 'abandoned attempt not kept';
end $$;

-- Another student cannot read this student's attempts.
reset role;
select set_config('request.jwt.claim.sub','a1000000-0000-0000-0000-000000000001',true);
set local role authenticated;
do $$ begin
  assert (select count(*) from public.quiz_attempts) = 0, 'owner can read student attempts through the table';
end $$;
reset role;
rollback;
