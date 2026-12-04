-- Local disposable DB only. Auth/storage contracts come from tests/bootstrap.sql.
-- All data rolls back. Requires migrations 0001–0007.
begin;
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-000000000001','ai-student@example.test'),
 ('00000000-0000-0000-0000-000000000002','ai-admin@example.test'),
 ('00000000-0000-0000-0000-000000000003','ai-owner@example.test');
update public.profiles set role='student' where role='owner';
update public.profiles set role='admin' where id='00000000-0000-0000-0000-000000000002';
update public.profiles set role='owner' where id='00000000-0000-0000-0000-000000000003';
insert into public.subjects(id,title,is_published) values('00000000-0000-0000-0000-000000000010','AI test',true);
insert into public.lessons(id,subject_id,title,is_published) values('00000000-0000-0000-0000-000000000020','00000000-0000-0000-0000-000000000010','AI test',true);
insert into public.question_banks(id,lesson_id,title) values('00000000-0000-0000-0000-000000000030','00000000-0000-0000-0000-000000000020','AI test');
insert into storage.objects(bucket_id,name,owner_id,metadata) values('ai-import-pdfs','00000000-0000-0000-0000-000000000002/00000000-0000-0000-0000-000000000030/00000000-0000-0000-0000-000000000040.pdf','00000000-0000-0000-0000-000000000002','{"size":100,"mimetype":"application/pdf"}');
create function pg_temp.expect_error(statement text,expected text) returns void language plpgsql as $$
declare got text;
begin
 begin execute statement; exception when others then got:=sqlerrm; end;
 assert got is not null and position(expected in got)>0,format('Expected %s, received %s',expected,coalesce(got,'SUCCESS'));
end $$;

do $$
declare
 u uuid:='00000000-0000-0000-0000-000000000002'; b uuid:='00000000-0000-0000-0000-000000000030'; j uuid; j2 uuid; lease jsonb;
 path text:='00000000-0000-0000-0000-000000000002/00000000-0000-0000-0000-000000000030/00000000-0000-0000-0000-000000000040.pdf';
 result jsonb:='{"complete":true,"questions":[],"warnings":[]}';
 payload jsonb:='[{"body":"Q one","choices":["A","B"],"correct_index":0,"explanation":"Metoprolol يثبط Beta 1 receptor.\nتفسير الخيارات: A صحيح؛ B غير صحيح.\nHigh-Yield: انتقائية — selectivity\nPDF page 1\nQ1: A"},{"body":" Q   one ","choices":["A","B"],"correct_index":0},{"body":"Q two","choices":["A","B"],"correct_index":1}]';
 n integer; r record; qid uuid; quiz jsonb; exam uuid;
begin
 -- JWT identities and table/RPC grants: no staging answers visible to any client role.
 for r in select * from (values('anon',''),('authenticated','00000000-0000-0000-0000-000000000001'),('authenticated',u::text),('authenticated','00000000-0000-0000-0000-000000000003')) as identities(role_name,uid) loop
  perform set_config('request.jwt.claim.sub',r.uid,true);
  execute format('set local role %I',r.role_name);
  perform pg_temp.expect_error('select * from public.ai_import_jobs','permission denied');
  perform pg_temp.expect_error(format('select public.ai_import_claim(%L,%L)',u,b),'permission denied');
  perform pg_temp.expect_error('select correct_index from public.questions','permission denied');
  select count(*) into n from storage.objects where bucket_id='ai-import-pdfs';
  assert n=case when r.uid=u::text then 1 else 0 end,'Uploaded PDF leaked across identities';
  perform pg_temp.expect_error(format('insert into storage.objects(bucket_id,name,owner_id) values(''ai-import-pdfs'',%L,%L)',path,'00000000-0000-0000-0000-000000000099'),'row-level security');
  if r.uid='' or r.uid='00000000-0000-0000-0000-000000000001' then
   perform pg_temp.expect_error(format('select public.ai_import_approve(%L,%L)',b,payload),case when r.uid='' then 'permission denied' else 'forbidden' end);
  end if;
  reset role;
 end loop;
 perform pg_temp.expect_error('select public.ai_import_guard(''00000000-0000-0000-0000-000000000001'')','forbidden');
 perform pg_temp.expect_error(format('select public.ai_import_source(%L,%L,''ai-import-pdfs'',%L)','00000000-0000-0000-0000-000000000003',b,path),'invalid_source');
 perform pg_temp.expect_error(format('select public.ai_import_source(%L,%L,''question-pdfs'',%L)',u,b,path),'invalid_source');
 update storage.objects set metadata='{"size":20971521,"mimetype":"application/pdf"}';
 perform pg_temp.expect_error(format('select public.ai_import_source(%L,%L,''ai-import-pdfs'',%L)',u,b,path),'invalid_source');
 update storage.objects set metadata='{"size":100,"mimetype":"text/plain"}';
 perform pg_temp.expect_error(format('select public.ai_import_source(%L,%L,''ai-import-pdfs'',%L)',u,b,path),'invalid_source');
 update storage.objects set metadata='{"size":100,"mimetype":"application/pdf"}';
 -- Atomic duplicate start; duplicate requests return the same job.
 j:=public.ai_import_create(u,b,'ai-import-pdfs',path,repeat('a',64),'extract',1,4,4,2);
 j2:=public.ai_import_create(u,b,'ai-import-pdfs',path,repeat('a',64),'extract',1,4,4,2);
 assert j=j2,'Duplicate starts created separate jobs';
 lease:=public.ai_import_claim(u,j);
 perform pg_temp.expect_error(format('select public.ai_import_claim(%L,%L)',u,j),'batch_busy');
 assert not public.ai_import_finish(u,j,gen_random_uuid(),result),'Wrong lease accepted';
 perform pg_temp.expect_error(format('select public.ai_import_finish(%L,%L,%L,''{"complete":false}'')',u,j,lease->>'lease'),'incomplete_output');
 perform pg_temp.expect_error(format('select public.ai_import_finish(%L,%L,%L,%L)',u,j,lease->>'lease',result||jsonb_build_object('padding',repeat('x',5242880))),'job_size_limit');
 assert public.ai_import_finish(u,j,(lease->>'lease')::uuid,result),'Valid batch failed';
 assert not public.ai_import_finish(u,j,(lease->>'lease')::uuid,result),'Stale lease duplicated batch';
 assert (select next_batch=1 from public.ai_import_jobs where id=j),'Incorrect progress';
 perform pg_temp.expect_error(format('select public.ai_import_claim(%L,%L)',u,j),'rate_limit');
 update public.ai_import_calls set created_at=now()-interval '2 minutes';
 lease:=public.ai_import_claim(u,j);
 assert public.ai_import_finish(u,j,(lease->>'lease')::uuid,null,'provider_busy');
 assert (select next_batch=1 and status='pending' from public.ai_import_jobs where id=j),'Failure advanced progress';
 update public.ai_import_calls set created_at=now()-interval '2 minutes';
 lease:=public.ai_import_claim(u,j);
 assert public.ai_import_finish(u,j,(lease->>'lease')::uuid,result);
 assert (select status='complete' from public.ai_import_jobs where id=j);
 -- Only unpublished banks; invalid output aborts existing validated importer atomically.
 perform set_config('request.jwt.claim.sub',u::text,true);
 set local role authenticated;
 perform public.ai_import_save_review(j,'[]');
 perform pg_temp.expect_error(format('select public.ai_import_approve(%L,''[{"body":"bad","choices":["A","B"],"correct_index":9}]'')',j),'out-of-range');
 reset role;
 assert (select count(*)=0 from public.questions where bank_id=b),'Invalid import partly inserted';
 update public.question_banks set pdf_path=b::text||'/source.pdf', is_published=true where id=b;
 set local role authenticated;
 perform pg_temp.expect_error(format('select public.ai_import_approve(%L,%L)',j,payload),'unpublish_before_import');
 reset role;
 update public.question_banks set is_published=false where id=b;
 set local role authenticated;
 n:=public.ai_import_approve(j,payload); assert n=2,'Duplicate stems not filtered';
 assert public.ai_import_approve(j,payload)=2,'Repeated approval not idempotent';
 reset role;
 assert (select count(*)=2 from public.questions where bank_id=b),'Repeated approval duplicated rows';
 assert (select explanation=payload->0->>'explanation' from public.questions where bank_id=b and body='Q one'),'Bilingual explanation was truncated or rewritten';
 assert (select not is_published and public.question_count(question_banks)=2 from public.question_banks where id=b),'Publishing or count regression';
 -- New job skips questions already in bank.
 j2:=public.ai_import_create(u,b,'ai-import-pdfs',path,repeat('b',64),'extract',1,1,1,1);
 update public.ai_import_jobs set status='complete',next_batch=1 where id=j2;
 set local role authenticated;
 assert public.ai_import_approve(j2,payload)=0,'Existing bank duplicates inserted';
 reset role;
 -- Cancellation fences late workers, retry cap and daily quotas survive job changes.
 j2:=public.ai_import_create(u,b,'ai-import-pdfs',path,repeat('c',64),'extract',1,1,1,1);
 update public.ai_import_calls set created_at=now()-interval '2 minutes';
 lease:=public.ai_import_claim(u,j2);
 update public.ai_import_jobs set status='cancelled',lease=null,lease_until=null where id=j2;
 assert not public.ai_import_finish(u,j2,(lease->>'lease')::uuid,result),'Cancelled result accepted';
 perform pg_temp.expect_error(format('select public.ai_import_create(%L,%L,''ai-import-pdfs'',%L,%L,''extract'',1,1,1,1)',u,b,path,repeat('d',64)),'daily_job_limit');
 update public.ai_import_jobs set status='pending' where id=j2;
 update public.ai_import_batches set attempts=3 where job_id=j2;
 update public.ai_import_calls set created_at=now()-interval '2 minutes';
 perform pg_temp.expect_error(format('select public.ai_import_claim(%L,%L)',u,j2),'retry_limit');
 update public.ai_import_batches set attempts=0 where job_id=j2;
 update public.ai_import_settings set calls_per_day=1;
 perform pg_temp.expect_error(format('select public.ai_import_claim(%L,%L)',u,j2),'daily_call_limit');
 for n in 1..3 loop perform public.ai_import_guard('00000000-0000-0000-0000-000000000003',true); end loop;
 perform pg_temp.expect_error('select public.ai_import_guard(''00000000-0000-0000-0000-000000000003'',true)','request_limit');
 for n in 1..60 loop perform public.ai_import_guard(u); end loop;
 perform pg_temp.expect_error(format('select public.ai_import_guard(%L)',u),'request_limit');
 -- Student quiz still works after AI append, with protected answers and no publication changes.
 update public.question_banks set is_published=true where id=b;
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
 set local role authenticated;
 select count(*) into n from public.questions where bank_id=b; assert n=2;
 select id into qid from public.questions where bank_id=b and body='Q one';
 quiz:=public.check_answer(qid,0); assert (quiz->>'is_correct')::boolean,'Study answer regression';
 quiz:=public.get_deep_dive(b); assert jsonb_typeof(quiz->'items')='array','Deep Dive regression';
 quiz:=public.start_exam(b); exam:=(quiz->>'attempt_id')::uuid;
 perform public.save_exam_answer(exam,qid,0);
 quiz:=public.finish_exam(exam); assert quiz is not null,'Exam regression';
 reset role;
end $$;
rollback;
