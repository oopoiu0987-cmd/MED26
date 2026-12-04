-- Isolated fixtures only. Run after 0001–0009. Never run against production.
begin;
insert into auth.users(id,email) values
 ('90000000-0000-0000-0000-000000000001','upgrade-owner@example.test'),
 ('90000000-0000-0000-0000-000000000002','upgrade-admin@example.test'),
 ('90000000-0000-0000-0000-000000000003','upgrade-student@example.test'),
 ('90000000-0000-0000-0000-000000000004','upgrade-other@example.test');
update public.profiles set role='student' where role='owner';
update public.profiles set role='owner' where id='90000000-0000-0000-0000-000000000001';
update public.profiles set role='admin' where id='90000000-0000-0000-0000-000000000002';
insert into public.subjects(id,title,is_published) values('90000000-0000-0000-0000-000000000010','Medicine',true);
insert into public.lessons(id,subject_id,title,is_published) values('90000000-0000-0000-0000-000000000020','90000000-0000-0000-0000-000000000010','Cardiology',true);
insert into public.question_banks(id,lesson_id,title,is_published) values
 ('90000000-0000-0000-0000-000000000030','90000000-0000-0000-0000-000000000020','Visible',true),
 ('90000000-0000-0000-0000-000000000031','90000000-0000-0000-0000-000000000020','Draft',false);
insert into public.questions(id,bank_id,body,choices,correct_index,explanation) values
 ('90000000-0000-0000-0000-000000000040','90000000-0000-0000-0000-000000000030','Identify the ECG','["Sinus rhythm","AF"]',0,'نظم جيبي Sinus rhythm'),
 ('90000000-0000-0000-0000-000000000041','90000000-0000-0000-0000-000000000030','Second question','["A","B"]',1,'شرح'),
 ('90000000-0000-0000-0000-000000000042','90000000-0000-0000-0000-000000000031','Hidden','["A","B"]',0,'Hidden explanation');
insert into public.flashcard_decks(id,lesson_id,title,is_published) values
 ('90000000-0000-0000-0000-000000000050','90000000-0000-0000-0000-000000000020','Published deck',true),
 ('90000000-0000-0000-0000-000000000051','90000000-0000-0000-0000-000000000020','Draft deck',false);
insert into public.flashcards(id,deck_id,front,back) values
 ('90000000-0000-0000-0000-000000000060','90000000-0000-0000-0000-000000000050','Front','Back'),
 ('90000000-0000-0000-0000-000000000061','90000000-0000-0000-0000-000000000051','Private front','Private back');
insert into public.question_media(question_id,kind,path,alt,category,verified_by) values
 ('90000000-0000-0000-0000-000000000040','question','90000000-0000-0000-0000-000000000040/90000000-0000-0000-0000-000000000070.webp','ECG trace','ECG','90000000-0000-0000-0000-000000000002'),
 ('90000000-0000-0000-0000-000000000040','explanation','90000000-0000-0000-0000-000000000040/90000000-0000-0000-0000-000000000071.webp','Annotated ECG','ECG','90000000-0000-0000-0000-000000000002'),
 ('90000000-0000-0000-0000-000000000042','question','90000000-0000-0000-0000-000000000042/90000000-0000-0000-0000-000000000072.webp','Private ECG','ECG','90000000-0000-0000-0000-000000000002');
insert into storage.objects(bucket_id,name) select 'question-images',path from public.question_media;
insert into public.question_details(question_id,option_rationales,high_yield) values('90000000-0000-0000-0000-000000000040','["Reason A","Reason B"]','High yield');
create function pg_temp.denied(statement text) returns void language plpgsql as $$
begin execute statement;raise exception 'Expected denial: %',statement;exception when insufficient_privilege or no_data_found then null;end $$;

-- Anonymous public reads, draft denial, and grants.
set local role anon;
do $$ begin
 assert (select count(*) from public.question_media)=1,'anonymous media leak';
 assert (select count(*) from storage.objects where bucket_id='question-images')=1,'anonymous object leak';
 assert (select count(*) from public.flashcards)=1,'draft flashcard leak';
 assert (select count(*) from public.question_details)=0,'anonymous details leak';
 perform pg_temp.denied('select correct_index from public.questions');
 perform pg_temp.denied('select public.student_dashboard()');
 perform pg_temp.denied('select public.review_flashcard(''90000000-0000-0000-0000-000000000060'',2)');
end $$;
reset role;
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000003',true);
set local role authenticated;
do $$ declare d jsonb; s jsonb; aid uuid; before_events bigint;begin
 assert (select count(*) from public.profiles)=1,'student directory leak';
 d:=public.student_dashboard();assert (d->>'answered')::integer=0,'fabricated dashboard';
 perform pg_temp.denied('select public.staff_overview()');
 perform pg_temp.denied('select public.archive_questions(array[''90000000-0000-0000-0000-000000000040''::uuid],true)');
 perform pg_temp.denied('update public.progress set is_correct=true');
 perform public.check_answer('90000000-0000-0000-0000-000000000040',1);
 d:=public.student_dashboard();assert (d->>'answered')::integer=1 and (d->>'correct')::integer=0,'incorrect dashboard totals';
 assert (d->>'streak')::integer=1,'streak wrong';
 select count(*) into before_events from public.learning_events;
 perform public.answer_feedback('90000000-0000-0000-0000-000000000040');
 assert (select count(*) from public.learning_events)=before_events,'viewing feedback records attempts';
 assert jsonb_array_length(public.review_queue())=1,'incorrect notebook missing';
 perform public.mark_difficult('90000000-0000-0000-0000-000000000041',true);
 assert exists(select 1 from public.question_reviews where difficult),'difficulty not persisted';
 perform public.check_answer('90000000-0000-0000-0000-000000000040',0);
 assert (select interval_days from public.question_reviews where question_id='90000000-0000-0000-0000-000000000040')=1,'review not spaced';
 perform public.check_answer('90000000-0000-0000-0000-000000000040',0);
 assert (select interval_days from public.question_reviews where question_id='90000000-0000-0000-0000-000000000040')=2,'review interval not advanced';
 d:=public.student_dashboard();assert (d->>'answered')::integer=1 and (d->>'correct')::integer=1,'latest-answer accuracy wrong';
 assert (d->'weekly'->0->>'answered')::integer=3,'weekly activity wrong';
 assert jsonb_array_length(d->'topics')=1,'topic stats missing';
 perform public.review_flashcard('90000000-0000-0000-0000-000000000060',3);
 assert (select interval_days from public.flashcard_reviews)=3,'flashcard not scheduled';
 perform pg_temp.denied('select public.review_flashcard(''90000000-0000-0000-0000-000000000061'',2)');
 insert into public.question_reports(question_id,message) values('90000000-0000-0000-0000-000000000040','Incorrect annotation');
 assert (select count(*) from public.question_reports)=1,'report missing';
 update public.question_reports set status='resolved';
 assert (select status from public.question_reports)='open','student resolved own report';
 s:=public.start_custom_exam(array['90000000-0000-0000-0000-000000000030'::uuid],2,0,false);aid:=(s->>'attempt_id')::uuid;
 assert (s->>'time_limit_seconds')::integer=0,'untimed exam not supported';
 assert jsonb_array_length(s->'questions')=2,'exam question count wrong';
 assert not ((s->'questions'->0)?'correct_index'),'answer leaked in exam payload';
 assert (public.start_exam('90000000-0000-0000-0000-000000000030')->>'attempt_id')::uuid=aid,'exam not resumed';
 perform pg_temp.denied('select public.check_answer(''90000000-0000-0000-0000-000000000040'',0)');
 perform pg_temp.denied('select public.answer_feedback(''90000000-0000-0000-0000-000000000040'')');
 perform pg_temp.denied('select public.get_deep_dive(''90000000-0000-0000-0000-000000000030'')');
 perform pg_temp.denied('select public.score_guest_exam(array[''90000000-0000-0000-0000-000000000040''::uuid],''{}'')');
 assert (select count(*) from public.question_media)=1,'explanation image leaked during exam';
 assert (select count(*) from public.question_details)=0,'rationales leaked during exam';
 perform public.save_exam_answer(aid,'90000000-0000-0000-0000-000000000040',0);
 perform public.flag_exam_question(aid,'90000000-0000-0000-0000-000000000041',true);
 assert jsonb_array_length(public.start_exam('90000000-0000-0000-0000-000000000030')->'flags')=1;
 select count(*) into before_events from public.learning_events;
 perform set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000004',true);
 assert (select count(*) from public.progress)=0,'cross-user progress leak';
 assert (select count(*) from public.question_reviews)=0,'cross-user review leak';
 assert (select count(*) from public.flashcard_reviews)=0,'cross-user cards leak';
 assert (select count(*) from public.question_reports)=0,'cross-user report leak';
 assert (select count(*) from public.quiz_attempts)=0,'cross-user attempt leak';
 begin perform public.finish_exam(aid);raise exception 'foreign exam readable';exception when no_data_found then null;end;
 perform set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000003',true);
 s:=public.finish_exam(aid);assert (s->>'score')::integer=1,'incorrect scoring';
 assert (s->'items'->0)?'topic','result missing topic';
 select count(*) into before_events from public.learning_events;
 perform public.finish_exam(aid);
 assert (select count(*) from public.learning_events)=before_events,'repeated submission double counts';
 assert (select count(*) from public.question_media)=2,'post-exam images missing';
 s:=public.start_custom_exam(array['90000000-0000-0000-0000-000000000030'::uuid],1,0,false);aid:=(s->>'attempt_id')::uuid;
 perform public.save_exam_answer(aid,'90000000-0000-0000-0000-000000000040',1);
 perform set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000002',true);
 begin perform public.archive_questions(array['90000000-0000-0000-0000-000000000040'::uuid],true);raise exception 'active question archive succeeded' using errcode='XX000';exception when raise_exception then null;end;
 perform set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000004',true);
 perform pg_temp.denied(format('select public.abandon_exam(%L)',aid));
 perform set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000003',true);
 select count(*) into before_events from public.learning_events;
 perform public.abandon_exam(aid);
 assert exists(select 1 from public.quiz_attempts where id=aid and abandoned and answers->>'90000000-0000-0000-0000-000000000040'='1'),'abandon lost saved answers';
 assert (select count(*) from public.learning_events)=before_events,'abandon changed progress';
 begin perform public.finish_exam(aid);raise exception 'abandoned exam scored' using errcode='XX000';exception when raise_exception then null;end;

end $$;
reset role;
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000002',true);
set local role authenticated;
do $$ begin
 assert (select count(*) from public.profiles)=1,'admin can read student directory';
 assert (select count(*) from public.question_media)=3,'staff cannot preview drafts';
 assert (select count(*) from public.activity_log)=0,'admin can read owner-only audit log directly';
 perform public.archive_questions(array['90000000-0000-0000-0000-000000000040'::uuid],true);
 perform set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000003',true);
 assert (select count(*) from public.progress)=1,'archiving removed progress';
 assert not exists(select 1 from public.questions where id='90000000-0000-0000-0000-000000000040'),'archive exposed';
 assert (select count(*) from storage.objects where bucket_id='question-images')=0,'archived media exposed';
 perform set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000002',true);
 assert (public.staff_overview()->>'questions')::integer=2,'archived question counted';
 update public.question_reports set status='resolved',resolution='Corrected image',resolved_by=auth.uid();
 assert (select status from public.question_reports)='resolved','report resolution missing';
 perform public.archive_questions(array['90000000-0000-0000-0000-000000000040'::uuid],false);
 assert (public.staff_overview()->>'questions')::integer=3,'restore failed';
 perform pg_temp.denied('select public.set_user_role(''90000000-0000-0000-0000-000000000004'',''admin'')');
end $$;
reset role;
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000001',true);
set local role authenticated;
select public.set_user_role('90000000-0000-0000-0000-000000000004','admin');
do $$ begin assert (select role from public.profiles where id='90000000-0000-0000-0000-000000000004')='admin','owner role management failed';end $$;
reset role;
-- Server clock enforces timed sessions even when the browser clock is modified.
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000003',true);
set local role authenticated;
select public.start_custom_exam(array['90000000-0000-0000-0000-000000000030'::uuid],1,60,false);
reset role;
update public.quiz_attempts set started_at=now()-interval '3 minutes' where status='in_progress';
set local role authenticated;
do $$ declare aid uuid;begin
 select id into aid from public.quiz_attempts where status='in_progress';
 begin perform public.save_exam_answer(aid,'90000000-0000-0000-0000-000000000040',0);raise exception 'expired answer accepted' using errcode='XX000';exception when raise_exception then null;end;
 perform public.finish_exam(aid);
end $$;
reset role;
-- Unpublishing a parent revokes media and cards even when children stay published.
update public.subjects set is_published=false where id='90000000-0000-0000-0000-000000000010';
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000003',true);
set local role authenticated;
do $$ begin
 assert (select count(*) from public.question_media)=0,'parent publication did not revoke media';
 assert (select count(*) from storage.objects where bucket_id='question-images')=0,'parent publication did not revoke objects';
 assert (select count(*) from public.flashcards)=0,'parent publication did not revoke cards';
 assert (public.student_dashboard()->>'answered')::integer=0,'dashboard exposed unpublished topic';
end $$;
reset role;
rollback;
