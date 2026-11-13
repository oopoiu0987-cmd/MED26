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
 u uuid:='00000000-0000-0000-0000-000000000002'; b uuid:='00000000-0000-0000-0000-000000000030'; j uuid; g uuid; c jsonb; n integer;
 path text:='00000000-0000-0000-0000-000000000002/00000000-0000-0000-0000-000000000030/00000000-0000-0000-0000-000000000040.pdf';
 empty_result jsonb:='{"complete":true,"questions":[],"warnings":[]}'; r jsonb; baseline jsonb; calls bigint;
begin
 set local role authenticated;
 perform pg_temp.expect_error(format('select public.ai_import_claim_v2(%L,%L)',u,b),'permission denied');
 perform pg_temp.expect_error(format('select public.ai_import_recover(%L,%L)',u,b),'permission denied');
 reset role;
 j:=public.ai_import_create(u,b,'ai-import-pdfs',path,repeat('a',64),'extract',1,6,6,3);
 perform pg_temp.expect_error(format('select public.ai_import_claim_v2(%L,%L)','00000000-0000-0000-0000-000000000003',j),'not_found');
 assert not public.ai_import_finish_v2(u,j,null,0,empty_result),'Null lease accepted';
 c:=public.ai_import_claim_v2(u,j);
 assert (c->>'start')::integer=1 and (c->>'end')::integer=2;
 r:=jsonb_build_object('complete',true,'questions',jsonb_build_array(jsonb_build_object('body','Completed original batch','sourcePage',1)),'warnings','[]'::jsonb);
 assert public.ai_import_finish_v2(u,j,(c->>'lease')::uuid,0,r);
 select result into baseline from public.ai_import_batches where job_id=j and batch_index=0;
 update public.ai_import_calls set created_at=now()-interval '2 minutes';
 c:=public.ai_import_claim_v2(u,j);
 assert public.ai_import_finish_v2(u,j,(c->>'lease')::uuid,0,null,'provider_timeout',60);
 assert (select adaptive from public.ai_import_batches where job_id=j and batch_index=1);
 perform pg_temp.expect_error(format('select public.ai_import_claim_v2(%L,%L)',u,j),'rate_limit');
 update public.ai_import_calls set created_at=now()-interval '2 minutes';
 update public.ai_import_batches set not_before=now()-interval '1 second' where job_id=j;
 c:=public.ai_import_claim_v2(u,j);assert (c->>'start')::integer=3 and (c->>'end')::integer=3;
 r:=jsonb_build_object('complete',true,'questions',jsonb_build_array(jsonb_build_object('body','Page three','sourcePage',3)),'warnings','[]'::jsonb);
 assert public.ai_import_finish_v2(u,j,(c->>'lease')::uuid,0,r);
 assert not public.ai_import_finish_v2(u,j,(c->>'lease')::uuid,0,r),'Replayed partial result accepted';
 assert (select next_batch=1 from public.ai_import_jobs where id=j),'Partial batch advanced prematurely';
 update public.ai_import_calls set created_at=now()-interval '2 minutes';
 c:=public.ai_import_claim_v2(u,j);assert (c->>'start')::integer=4 and (c->>'part')::integer=1;
 perform pg_temp.expect_error(format('select public.ai_import_claim_v2(%L,%L)',u,j),'batch_busy');
 for n in 1..3 loop
  if n>1 then
   update public.ai_import_calls set created_at=now()-interval '2 minutes';
   update public.ai_import_batches set not_before=null where job_id=j;
   c:=public.ai_import_claim_v2(u,j);
  end if;
  assert (c->>'part')::integer=1,'Recovery repeated successful page';
  assert public.ai_import_finish_v2(u,j,(c->>'lease')::uuid,1,null,'provider_timeout',60);
 end loop;
 assert public.ai_import_recover(u,j);
 assert (select parts->'0'->'questions'->0->>'body'='Page three' from public.ai_import_batches where job_id=j and batch_index=1),'Recovery lost successful page';
 update public.ai_import_calls set created_at=now()-interval '2 minutes';
 update public.ai_import_batches set not_before=null where job_id=j;
 c:=public.ai_import_claim_v2(u,j);assert (c->>'part')::integer=1;
 r:=jsonb_build_object('complete',true,'questions',jsonb_build_array(jsonb_build_object('body','Page four','sourcePage',4)),'warnings','[]'::jsonb);
 assert public.ai_import_finish_v2(u,j,(c->>'lease')::uuid,1,r);
 assert (select jsonb_array_length(result->'questions')=2 and result->'questions'->0->>'body'='Page three' and result->'questions'->1->>'body'='Page four' from public.ai_import_batches where job_id=j and batch_index=1),'Lost/duplicated/reordered page results';
 assert (select result=baseline from public.ai_import_batches where job_id=j and batch_index=0),'Completed results changed';
 -- Exhaust a new part. Recovery never resets shared quota or completed results.
 for n in 1..3 loop
  update public.ai_import_calls set created_at=now()-interval '2 minutes';
  update public.ai_import_batches set not_before=null where job_id=j;
  c:=public.ai_import_claim_v2(u,j);
  assert public.ai_import_finish_v2(u,j,(c->>'lease')::uuid,(c->>'part')::integer,null,'provider_timeout',60);
 end loop;
 perform pg_temp.expect_error(format('select public.ai_import_claim_v2(%L,%L)',u,j),'retry_limit');
 select count(*) into calls from public.ai_import_calls;
 assert public.ai_import_recover(u,j);
 assert (select count(*)=calls from public.ai_import_calls),'Recovery changed quota history';
 assert (select result=baseline from public.ai_import_batches where job_id=j and batch_index=0);
 perform pg_temp.expect_error(format('select public.ai_import_claim_v2(%L,%L)',u,j),'rate_limit');
 update public.ai_import_batches set attempts=3 where job_id=j and batch_index=2;
 assert public.ai_import_recover(u,j);
 update public.ai_import_batches set attempts=3 where job_id=j and batch_index=2;
 perform pg_temp.expect_error(format('select public.ai_import_recover(%L,%L)',u,j),'recovery_limit');
 -- A hard-interrupted worker's expired lease can be recovered, but stale commits cannot win.
 update public.ai_import_batches set attempts=0,not_before=null where job_id=j and batch_index=2;
 update public.ai_import_calls set created_at=now()-interval '2 minutes';
 c:=public.ai_import_claim_v2(u,j);
 update public.ai_import_jobs set lease_until=now()-interval '1 second' where id=j;
 assert not public.ai_import_finish_v2(u,j,(c->>'lease')::uuid,(c->>'part')::integer,empty_result);
 -- Generation split preserves the requested count. Zero-allocation pages spend no API quota.
 g:=public.ai_import_create(u,b,'ai-import-pdfs',path,repeat('b',64),'generate',1,2,2,1);
 update public.ai_import_calls set created_at=now()-interval '2 minutes';
 c:=public.ai_import_claim_v2(u,g);
 assert public.ai_import_finish_v2(u,g,(c->>'lease')::uuid,0,null,'provider_timeout',0);
 update public.ai_import_calls set created_at=now()-interval '2 minutes';
 c:=public.ai_import_claim_v2(u,g);assert (c->>'count')::integer=1;
 r:=jsonb_build_object('complete',true,'questions',jsonb_build_array(jsonb_build_object('body','Generated question','sourcePage',1)),'warnings','[]'::jsonb);
 assert public.ai_import_finish_v2(u,g,(c->>'lease')::uuid,0,r);
 update public.ai_import_calls set created_at=now()-interval '2 minutes';
 select count(*) into calls from public.ai_import_calls;
 c:=public.ai_import_claim_v2(u,g);assert (c->>'count')::integer=0;
 assert (select count(*)=calls from public.ai_import_calls),'Zero-allocation part spent quota';
 assert public.ai_import_finish_v2(u,g,(c->>'lease')::uuid,1,empty_result);
 assert (select status='complete' from public.ai_import_jobs where id=g);
 assert (select jsonb_array_length(result->'questions')=1 from public.ai_import_batches where job_id=g);
 assert (select count(*)=0 from public.questions where bank_id=b),'Recovery modified question bank';
 -- Shared daily quota still applies after recovery.
 update public.ai_import_jobs set lease=null,lease_until=null where id=j;
 update public.ai_import_settings set calls_per_day=1;
 perform pg_temp.expect_error(format('select public.ai_import_claim_v2(%L,%L)',u,j),'daily_call_limit');
 update public.ai_import_jobs set status='cancelled',lease=null,lease_until=null where id=j;
 assert not public.ai_import_finish_v2(u,j,(c->>'lease')::uuid,0,empty_result),'Cancelled result committed';
end $$;
rollback;
