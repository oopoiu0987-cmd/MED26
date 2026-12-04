// Disposable PostgreSQL only. No URLs, credentials, production connections or data writes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';

test('0031 reproduces and fixes AI exam bypass, malformed reviews, zero-allocation quota deadlock and lease budget', async () => {
  const db = new PGlite();
  const u = '10000000-0000-0000-0000-000000000001';
  const admin = '10000000-0000-0000-0000-000000000002';
  const bank = '10000000-0000-0000-0000-000000000030';
  const q = '10000000-0000-0000-0000-000000000040';
  const job = '10000000-0000-0000-0000-000000000050';
  try {
    await db.exec(readFileSync('tests/bootstrap.sql', 'utf8'));
    for (const name of readdirSync('supabase/migrations').sort().filter(n => Number(n.slice(0, 4)) <= 27))
      await db.exec(readFileSync(`supabase/migrations/${name}`, 'utf8'));
    await db.exec(`
      insert into auth.users(id,email) values ('${u}','ai-student@test.invalid'),('${admin}','ai-admin@test.invalid');
      update public.profiles set role='student' where id='${u}';
      update public.profiles set role='admin' where id='${admin}';
      insert into public.subjects(id,title,is_published) values ('10000000-0000-0000-0000-000000000010','AI test',true);
      insert into public.lessons(id,subject_id,title,is_published) values ('10000000-0000-0000-0000-000000000020','10000000-0000-0000-0000-000000000010','AI test',true);
      insert into public.question_banks(id,lesson_id,title,is_published) values ('${bank}','10000000-0000-0000-0000-000000000020','AI test',true);
      insert into public.questions(id,bank_id,position,body,choices,correct_index) values ('${q}','${bank}',0,'Question','["A","B"]',0);
      insert into public.quiz_attempts(user_id,bank_id,mode,score,total,status,question_ids) values ('${u}','${bank}','exam',0,1,'in_progress',array['${q}']::uuid[]);
      insert into public.ai_import_jobs(id,user_id,bank_id,bucket,path,sha256,mode,requested_count,page_count,covered_pages,total_batches)
      values ('${job}','${admin}','${bank}','ai-import-pdfs','fixture.pdf',repeat('a',64),'generate',1,2,2,1);
      insert into public.ai_import_batches(job_id,batch_index,adaptive,parts) values ('${job}',0,true,'{"0":{"complete":true,"questions":[],"warnings":[]}}');
      insert into public.ai_import_calls(user_id,created_at) values ('${admin}',now()-interval '2 minutes');
      update public.ai_import_settings set calls_per_day=1;
      set role authenticated;
      set request.jwt.claim.sub='${u}';
    `);
    const oldContext = (await db.query(`select public.get_ai_question_context('${q}') as c`)).rows[0].c;
    assert.equal(oldContext.correct_index, 0, 'Expected to reproduce pre-fix exam-answer bypass');
    await db.exec(`reset role; set request.jwt.claim.sub='${admin}'; update public.ai_import_jobs set status='complete' where id='${job}'; set role authenticated;`);
    await db.query(`select public.ai_import_save_review('${job}','[{}]')`);
    await db.exec(`reset role; update public.ai_import_jobs set status='pending' where id='${job}';`);
    await assert.rejects(db.query(`select public.ai_import_claim_v2('${admin}','${job}')`), /daily_call_limit/);
    await db.exec(readFileSync('supabase/migrations/0031_ai_audit_fixes.sql', 'utf8'));
    await db.exec(`set role authenticated; set request.jwt.claim.sub='${u}';`);
    await assert.rejects(db.query(`select public.get_ai_question_context('${q}')`), /answer blocked: exam open/);
    await assert.rejects(db.query(`select public.ai_explain_claim()`), /daily_call_limit/);
    await assert.rejects(db.query('select * from public.ai_import_calls'), /permission denied/);
    await db.exec(`reset role; update public.quiz_attempts set status='submitted' where user_id='${u}'; set role authenticated;`);
    assert.equal((await db.query(`select public.get_ai_question_context('${q}') as c`)).rows[0].c.correct_index, 0);
    await db.exec(`set request.jwt.claims='{"is_anonymous":true}';`);
    await assert.rejects(db.query(`select public.get_ai_question_context('${q}')`), /unauthorized/);
    await assert.rejects(db.query(`select public.ai_explain_claim()`), /unauthorized/);
    await db.exec(`set request.jwt.claims='{}'; set request.jwt.claim.sub='${admin}';`);
    await assert.rejects(db.query(`select public.ai_import_save_review('${job}','[{}]')`), /invalid_review/);
    await db.exec('reset role;');
    const claim = (await db.query(`select public.ai_import_claim_v2('${admin}','${job}') as c`)).rows[0].c;
    assert.equal(claim.count, 0); assert.equal(claim.part, 1);
    assert.equal((await db.query('select count(*)::integer as n from public.ai_import_calls')).rows[0].n, 1, 'Zero generation consumed quota');
    assert.equal((await db.query(`select extract(epoch from lease_until-now())::integer as seconds from public.ai_import_jobs where id='${job}'`)).rows[0].seconds, 150);
    assert.equal((await db.query(`select review from public.ai_import_jobs where id='${job}'`)).rows[0].review[0].constructor, Object, 'Existing review was removed');
    await db.exec(`update public.ai_import_settings set calls_per_day=30; set role authenticated; set request.jwt.claim.sub='${u}';`);
    await db.query('select public.ai_explain_claim()');
    await assert.rejects(db.query('select public.ai_explain_claim()'), /rate_limit/);
    await db.exec(`reset role; update public.ai_import_jobs set status='complete',lease=null,lease_until=null where id='${job}'; set role authenticated; set request.jwt.claim.sub='${admin}';`);
    const review = [{ body: '', choices: ['', ''], correctIndex: null, explanation: '', distractors: ['', ''], highYield: '',
      sourcePage: 1, warning: '', imageDependent: false, answerEvidence: '', selected: false, reviewed: false }];
    await db.query('select public.ai_import_save_review($1,$2)', [job, JSON.stringify(review)]);
    console.log('PASS pre/post SQL reproduction: exam leak, malformed review, zero quota deadlock, 150s lease, shared quota');
  } finally { await db.close(); }
});
