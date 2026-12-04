-- Isolated learning fixtures, rolled back; never run this file on production.
begin;
insert into auth.users(id,email) values
 ('33000000-0000-0000-0000-000000000001','learning-student@example.test'),
 ('33000000-0000-0000-0000-000000000002','learning-other@example.test');
insert into public.subjects(id,title,is_published) values('33000000-0000-0000-0000-000000000010','Learning',true);
insert into public.lessons(id,subject_id,title,is_published) values('33000000-0000-0000-0000-000000000020','33000000-0000-0000-0000-000000000010','Lesson',true);
insert into public.question_banks(id,lesson_id,title,is_published) values
 ('33000000-0000-0000-0000-000000000030','33000000-0000-0000-0000-000000000020','Published',true),
 ('33000000-0000-0000-0000-000000000031','33000000-0000-0000-0000-000000000020','Draft',false);
insert into public.questions(id,bank_id,body,choices,correct_index,position)
select ('33000000-0000-0001-0000-'||lpad(n::text,12,'0'))::uuid,'33000000-0000-0000-0000-000000000030','Question '||n,'["A","B"]',0,n from generate_series(1,205) n;
insert into public.progress(user_id,question_id,selected_index,is_correct)
select '33000000-0000-0000-0000-000000000001',id,case when position=205 then 0 else 1 end,position=205 from public.questions where bank_id='33000000-0000-0000-0000-000000000030';
update public.question_reviews set due_at=now()-interval '1 minute' where user_id='33000000-0000-0000-0000-000000000001' and question_id<>'33000000-0000-0001-0000-000000000205';
insert into public.bookmarks(user_id,question_id) values('33000000-0000-0000-0000-000000000001','33000000-0000-0001-0000-000000000205');
insert into public.flashcard_decks(id,lesson_id,title,is_published) values('33000000-0000-0000-0000-000000000050','33000000-0000-0000-0000-000000000020','Published cards',true);
insert into public.flashcards(id,deck_id,front,back) values('33000000-0000-0000-0000-000000000060','33000000-0000-0000-0000-000000000050','Front','Back');

select set_config('request.jwt.claim.sub','33000000-0000-0000-0000-000000000001',true);
set local role authenticated;
do $$ declare first_batch jsonb; next_batch jsonb; s jsonb; qid uuid; begin
 -- Exact repaired persistence semantics; no UPDATE privilege is required.
 insert into public.student_bank_tasks(bank_id) values('33000000-0000-0000-0000-000000000030') on conflict(user_id,bank_id) do nothing;
 insert into public.student_bank_tasks(bank_id) values('33000000-0000-0000-0000-000000000030') on conflict(user_id,bank_id) do nothing;
 assert (select count(*) from public.student_bank_tasks)=1,'checklist is not idempotent';
 assert (select user_id from public.student_bank_tasks)=auth.uid(),'checklist default identity missing';
 assert not has_table_privilege('authenticated','public.student_bank_tasks','UPDATE'),'checklist gained unnecessary UPDATE grant';
 begin
   insert into public.student_bank_tasks(bank_id) values('33000000-0000-0000-0000-000000000031');
   raise exception 'draft bank task accepted' using errcode='XX000';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub','33000000-0000-0000-0000-000000000002',true);
 assert (select count(*) from public.student_bank_tasks)=0,'cross-user task leak';
 assert jsonb_array_length(public.review_queue_for_filter('saved'))=0,'cross-user review leak';
 perform set_config('request.jwt.claim.sub','33000000-0000-0000-0000-000000000001',true);

 -- The legacy mixed queue proves the starvation case: 200 due entries hide the saved question.
 assert jsonb_array_length(public.review_queue())=200,'legacy queue limit changed';
 assert not exists(select 1 from jsonb_array_elements(public.review_queue()) x where (x->>'saved')::boolean),'starvation fixture is invalid';
 assert jsonb_array_length(public.review_queue_for_filter('saved'))=1,'saved filter applied after LIMIT';
 first_batch:=public.review_queue_for_filter('wrong');
 assert jsonb_array_length(first_batch)=200,'filtered batch limit wrong';
 perform public.check_answer('33000000-0000-0001-0000-000000000001',0);
 next_batch:=public.review_queue_for_filter('wrong',(first_batch->199->>'id')::uuid);
 assert jsonb_array_length(next_batch)=4,'keyset pagination skipped rows after a review';
 assert next_batch->0->>'id'='33000000-0000-0001-0000-000000000201','keyset cursor/order wrong';
 assert (select interval_days from public.question_reviews where question_id='33000000-0000-0001-0000-000000000001')=1,'correct review interval wrong';
 perform public.check_answer('33000000-0000-0001-0000-000000000001',1);
 assert (select repetitions=0 and interval_days=0 and due_at between now()+interval '9 minutes' and now()+interval '11 minutes' from public.question_reviews where question_id='33000000-0000-0001-0000-000000000001'),'wrong answer did not reset review';
 assert not exists(select 1 from jsonb_array_elements(public.review_queue_for_filter('due')) x where x->>'id'='33000000-0000-0001-0000-000000000001'),'future-due wrong answer is due too early';
 perform public.mark_difficult('33000000-0000-0001-0000-000000000204',true);
 assert jsonb_array_length(public.review_queue_for_filter('difficult'))=1,'difficult filter wrong';
 begin perform public.review_queue_for_filter('invalid');raise exception 'invalid filter accepted' using errcode='XX000';exception when invalid_parameter_value then null;end;

 s:=public.start_custom_exam(array['33000000-0000-0000-0000-000000000030'::uuid],2,0,false);
 qid:=(s->'questions'->0->>'id')::uuid;
 assert not exists(select 1 from jsonb_array_elements(public.review_queue_for_filter('wrong')) x where (x->>'id')::uuid=qid),'open-exam question offered for review';
 assert not exists(select 1 from jsonb_array_elements(public.review_queue()) x where (x->>'id')::uuid=qid),'legacy queue offered blocked question';
 perform public.abandon_exam((s->>'attempt_id')::uuid);
 assert exists(select 1 from jsonb_array_elements(public.review_queue_for_filter('wrong')) x where (x->>'id')::uuid=qid),'abandoned exam question still blocked';

 perform public.review_flashcard('33000000-0000-0000-0000-000000000060',0);
 assert (select interval_days=0 and repetitions=0 and due_at between now()+interval '9 minutes' and now()+interval '11 minutes' from public.flashcard_reviews),'again flashcard schedule wrong';
 begin perform public.review_flashcard('33000000-0000-0000-0000-000000000060',4);raise exception 'invalid grade accepted' using errcode='XX000';exception when raise_exception then null;end;
 begin perform public.review_flashcard('33000000-0000-0000-0000-000000000060',2);raise exception 'duplicate grade accepted' using errcode='XX000';exception when raise_exception then null;end;
 delete from public.student_bank_tasks where bank_id='33000000-0000-0000-0000-000000000030';
 assert (select count(*) from public.student_bank_tasks)=0,'unchecking task failed';
end $$;
reset role;
-- Backdate only disposable review fixtures to exercise valid repeated grades.
update public.flashcard_reviews set reviewed_at=now()-interval '1 minute';
set local role authenticated;
select public.review_flashcard('33000000-0000-0000-0000-000000000060',1);
do $$ begin assert (select interval_days from public.flashcard_reviews)=1,'hard card interval wrong';end $$;
reset role;
update public.flashcard_reviews set reviewed_at=now()-interval '1 minute',interval_days=40;
set local role authenticated;
select public.review_flashcard('33000000-0000-0000-0000-000000000060',2);
do $$ begin assert (select interval_days from public.flashcard_reviews)=60,'good card cap wrong';end $$;
reset role;
update public.flashcard_reviews set reviewed_at=now()-interval '1 minute';
set local role authenticated;
select public.review_flashcard('33000000-0000-0000-0000-000000000060',3);
do $$ begin assert (select interval_days from public.flashcard_reviews)=90,'easy card cap wrong';end $$;
reset role;
update public.subjects set is_published=false where id='33000000-0000-0000-0000-000000000010';
set local role authenticated;
do $$ begin
 assert jsonb_array_length(public.review_queue_for_filter('wrong'))=0,'unpublished ancestor exposed review';
 assert (select count(*) from public.flashcards)=0,'unpublished ancestor exposed cards';
 assert (select count(*) from public.progress)=205,'unpublishing deleted progress';
end $$;
reset role;
set local role anon;
do $$ begin
 begin perform public.review_queue_for_filter('due');raise exception 'anonymous review allowed' using errcode='XX000';exception when insufficient_privilege then null;end;
end $$;
reset role;
rollback;
