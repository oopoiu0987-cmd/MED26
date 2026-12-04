// Disposable PostgreSQL only. This runner never accepts a connection URL.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
const db = new PGlite();
try {
  await db.exec(readFileSync('tests/bootstrap.sql', 'utf8'));
  const base = readdirSync('supabase/migrations').sort().filter((f) => /^00(?:0[1-9]|1[0-9]|2[0-7])_/.test(f));
  for (const name of base) await db.exec(readFileSync(`supabase/migrations/${name}`, 'utf8'));
  await db.exec(`begin;
    insert into auth.users(id,email) values
    ('a0340000-0000-0000-0000-000000000001','owner@example.test'),
    ('a0340000-0000-0000-0000-000000000002','admin@example.test'),
    ('a0340000-0000-0000-0000-000000000003','student@example.test');
    update public.profiles set role='owner' where id='a0340000-0000-0000-0000-000000000001';
    update public.profiles set role='admin' where id='a0340000-0000-0000-0000-000000000002';
    insert into public.subjects(id,title) values('a0340000-0000-0000-0000-000000000010','Subject');
    insert into public.lessons(id,subject_id,title) values('a0340000-0000-0000-0000-000000000020','a0340000-0000-0000-0000-000000000010','Lesson');
    insert into public.question_banks(id,lesson_id,title) values('a0340000-0000-0000-0000-000000000030','a0340000-0000-0000-0000-000000000020','Empty');
    select set_config('request.jwt.claim.sub','a0340000-0000-0000-0000-000000000002',true);
    set local role authenticated;
    do $$begin
      assert (select count(*) from public.activity_log)>0,'baseline activity leak not reproduced';
      assert (select count(*) from public.profiles)=1,'baseline hidden staff not reproduced';
      update public.question_banks set is_published=true where id='a0340000-0000-0000-0000-000000000030';
      perform public.create_chat_channel('Authored by admin',null);
    end$$;
    reset role;
    select set_config('request.jwt.claim.sub','a0340000-0000-0000-0000-000000000003',true);
    set local role authenticated;
    select public.record_user_activity('delete','subjects','a0340000-0000-0000-0000-000000000010','{"label":"forged"}');
    reset role;
    select set_config('request.jwt.claim.sub','a0340000-0000-0000-0000-000000000001',true);
    set local role authenticated;
    do $$begin
      perform public.set_user_role('a0340000-0000-0000-0000-000000000099','admin');
      begin
        perform public.remove_user_from_site('a0340000-0000-0000-0000-000000000002');
        raise exception 'expected authored-user deletion FK failure' using errcode='XX000';
      exception when foreign_key_violation then null; end;
    end$$;
    reset role;
    do $$begin
      assert exists(select 1 from public.activity_log where action='delete' and details->>'label'='forged'),'forged event absent';
      assert has_function_privilege('anon','public.list_owner_activity(integer)','EXECUTE'),'PUBLIC execute baseline absent';
    end$$;
    rollback;`);
  console.log('REPRODUCED baseline: admin direct activity leak, hidden staff directory, forged student deletion event, empty publication bypass, silent missing role target, authored-user FK deletion failure, anon default EXECUTE');
  await db.exec(readFileSync('supabase/migrations/0034_admin_audit_fixes.sql', 'utf8'));
  console.log('PASS migration 0034_admin_audit_fixes.sql');
  await db.exec(readFileSync('supabase/tests/admin_audit.sql', 'utf8'));
  console.log('PASS focused admin/chat/activity SQL regression assertions');
} catch (error) {
  console.error(error.message, error.where ?? '', error.detail ?? '');
  process.exitCode = 1;
} finally { await db.close(); }
