-- Run as postgres after migrations 0001–0006 in a test database. All fixtures roll back.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'count-student@example.test'),
  ('00000000-0000-0000-0000-000000000002', 'count-admin@example.test'),
  ('00000000-0000-0000-0000-000000000003', 'count-owner@example.test');
-- Preserve any existing owner while testing the owner role inside this transaction.
update public.profiles set role = 'student' where role = 'owner';
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-000000000002';
update public.profiles set role = 'owner' where id = '00000000-0000-0000-0000-000000000003';

insert into public.subjects (id, title, is_published)
values ('00000000-0000-0000-0000-000000000010', 'Count test', true);
insert into public.lessons (id, subject_id, title, is_published)
values ('00000000-0000-0000-0000-000000000020', '00000000-0000-0000-0000-000000000010', 'Count test', true);
insert into public.question_banks (id, lesson_id, title, is_published) values
  ('00000000-0000-0000-0000-000000000030', '00000000-0000-0000-0000-000000000020', 'Published', true),
  ('00000000-0000-0000-0000-000000000031', '00000000-0000-0000-0000-000000000020', 'Empty', true),
  ('00000000-0000-0000-0000-000000000032', '00000000-0000-0000-0000-000000000020', 'Draft', false);
insert into public.questions (bank_id, body, choices, correct_index, explanation)
select bank, 'Question', '["A", "B"]'::jsonb, 0, 'Protected'
from unnest(array[
  '00000000-0000-0000-0000-000000000030'::uuid,
  '00000000-0000-0000-0000-000000000030'::uuid,
  '00000000-0000-0000-0000-000000000032'::uuid
]) bank;

create function pg_temp.assert_denied(statement text) returns void language plpgsql as $$
begin
  execute statement;
  raise exception 'Expected permission denied: %', statement;
exception when insufficient_privilege then null;
end $$;

do $$
declare
  identity integer;
  viewer integer;
  staff boolean;
  counts bigint[];
  hidden_count bigint;
begin
  -- Guest, student, admin, owner all use the same invoker function.
  for identity in 0..3 loop
    staff := identity >= 2;
    perform set_config('request.jwt.claim.sub', case when identity = 0 then ''
      else '00000000-0000-0000-0000-' || lpad(identity::text, 12, '0') end, true);
    if identity = 0 then set local role anon;
    else set local role authenticated;
    end if;

    select array_agg(public.question_count(b) order by b.id) into counts
    from public.question_banks b
    where b.lesson_id = '00000000-0000-0000-0000-000000000020';
    assert counts = case when staff then array[2, 0, 1]::bigint[] else array[2, 0]::bigint[] end,
      'Incorrect counts or draft bank visibility';

    -- Even a fabricated composite argument cannot bypass question RLS.
    select public.question_count(jsonb_populate_record(null::public.question_banks,
      '{"id":"00000000-0000-0000-0000-000000000032"}')) into hidden_count;
    assert hidden_count = case when staff then 1 else 0 end, 'Draft question count leaked';

    -- Phase 5 protections remain in force for every client role, including staff.
    perform pg_temp.assert_denied('select correct_index from public.questions');
    perform pg_temp.assert_denied('select explanation from public.questions');
    perform pg_temp.assert_denied('select * from public.questions');
    perform pg_temp.assert_denied('insert into public.quiz_attempts (score) values (1)');
    perform pg_temp.assert_denied('update public.progress set is_correct = true');
    perform pg_temp.assert_denied('update public.profiles set role = ''owner''');
    if not staff then
      perform pg_temp.assert_denied('select public.staff_list_questions(''00000000-0000-0000-0000-000000000030'')');
    end if;
    reset role;
  end loop;

  -- Unpublishing either ancestor hides questions from guests and students too.
  for identity in 0..1 loop
    if identity = 0 then
      update public.lessons set is_published = false where id = '00000000-0000-0000-0000-000000000020';
    else
      update public.lessons set is_published = true where id = '00000000-0000-0000-0000-000000000020';
      update public.subjects set is_published = false where id = '00000000-0000-0000-0000-000000000010';
    end if;
    for viewer in 0..1 loop
      perform set_config('request.jwt.claim.sub', case when viewer = 0 then ''
        else '00000000-0000-0000-0000-000000000001' end, true);
      if viewer = 0 then set local role anon;
      else set local role authenticated;
      end if;
      select public.question_count(jsonb_populate_record(null::public.question_banks,
        '{"id":"00000000-0000-0000-0000-000000000030"}')) into hidden_count;
      assert hidden_count = 0, 'Unpublished ancestor leaked question count';
      reset role;
    end loop;
  end loop;
end $$;

rollback;
