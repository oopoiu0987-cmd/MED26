import { test } from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

test('learning audit SQL: persistence, scheduler, filtered keyset queues and RLS', async () => {
  const db = new PGlite();
  try {
    await db.exec(readFileSync('tests/bootstrap.sql', 'utf8'));
    // Fixed historical baseline plus our migration: parallel audit migrations are
    // covered by the parent integration run, not by this isolated domain test.
    const names = readdirSync('supabase/migrations').sort().filter((name) => Number(name.slice(0, 4)) <= 27 || name === '0033_learning_audit_fixes.sql');
    for (const name of names.filter((value) => value !== '0033_learning_audit_fixes.sql')) await db.exec(readFileSync(`supabase/migrations/${name}`, 'utf8'));
    await db.exec(`
      begin;
      insert into auth.users(id,email) values('33000000-0000-0000-0000-000000009001','old-learning@example.test');
      insert into public.subjects(id,title,is_published) values('33000000-0000-0000-0000-000000009010','Old',true);
      insert into public.lessons(id,subject_id,title,is_published) values('33000000-0000-0000-0000-000000009020','33000000-0000-0000-0000-000000009010','Old',true);
      insert into public.question_banks(id,lesson_id,title,is_published) values('33000000-0000-0000-0000-000000009030','33000000-0000-0000-0000-000000009020','Old',true);
      select set_config('request.jwt.claim.sub','33000000-0000-0000-0000-000000009001',true);
      set local role authenticated;
      do $$ begin
        assert (select not atthasdef from pg_attribute where attrelid='public.student_bank_tasks'::regclass and attname='user_id'),'old user_id default was unexpectedly present';
        begin
          insert into public.student_bank_tasks(bank_id) values('33000000-0000-0000-0000-000000009030')
          on conflict(user_id,bank_id) do update set bank_id=excluded.bank_id;
          raise exception 'old upsert unexpectedly succeeded' using errcode='XX000';
        exception when insufficient_privilege then null; end;
        begin
          insert into public.student_bank_tasks(bank_id) values('33000000-0000-0000-0000-000000009030');
          raise exception 'old insert unexpectedly had a user default' using errcode='XX000';
        exception when insufficient_privilege or not_null_violation then null; end;
      end $$;
      reset role;
      rollback;
    `);
    await db.exec(readFileSync('supabase/migrations/0033_learning_audit_fixes.sql', 'utf8'));
    await db.exec(readFileSync('supabase/tests/learning_audit.sql', 'utf8'));
  } finally { await db.close(); }
});
