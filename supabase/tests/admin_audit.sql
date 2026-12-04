-- Disposable test fixtures only. Never run this file on a live database.
begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('a0340000-0000-0000-0000-000000000001','owner@example.test','{"full_name":"Owner"}'),
 ('a0340000-0000-0000-0000-000000000002','admin@example.test','{"full_name":"Admin"}'),
 ('a0340000-0000-0000-0000-000000000003','student@example.test','{}'),
 ('a0340000-0000-0000-0000-000000000004','removed@example.test','{"full_name":"Former admin"}');
update public.profiles set role='student' where role='owner';
update public.profiles set role='owner' where id='a0340000-0000-0000-0000-000000000001';
update public.profiles set role='admin' where id in ('a0340000-0000-0000-0000-000000000002','a0340000-0000-0000-0000-000000000004');
insert into public.subjects(id,title,is_published) values ('a0340000-0000-0000-0000-000000000010','Subject',true);
insert into public.lessons(id,subject_id,title,is_published) values
 ('a0340000-0000-0000-0000-000000000020','a0340000-0000-0000-0000-000000000010','Lesson',true),
 ('a0340000-0000-0000-0000-000000000021','a0340000-0000-0000-0000-000000000010','Other lesson',false);
insert into public.question_banks(id,lesson_id,title,is_published) values
 ('a0340000-0000-0000-0000-000000000030','a0340000-0000-0000-0000-000000000020','Bank',true),
 ('a0340000-0000-0000-0000-000000000031','a0340000-0000-0000-0000-000000000020','Empty',false),
 ('a0340000-0000-0000-0000-000000000032','a0340000-0000-0000-0000-000000000021','Other bank',false);
insert into public.questions(id,bank_id,position,body,choices,correct_index) values
 ('a0340000-0000-0000-0000-000000000040','a0340000-0000-0000-0000-000000000030',0,'Question A','["A","B"]',0),
 ('a0340000-0000-0000-0000-000000000041','a0340000-0000-0000-0000-000000000030',1,'Question B','["A","B"]',1);
create function pg_temp.denied(statement text) returns void language plpgsql as $$
begin execute statement; raise exception 'expected denial: %',statement using errcode='XX000';
exception when insufficient_privilege or no_data_found or invalid_parameter_value then null; end $$;

-- No admin API/internal trigger is executable by PUBLIC or anon. Guest contracts remain.
do $$ declare r record; begin
 for r in select p.oid,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.proname in ('set_user_role','remove_user_from_site','list_admin_activity','list_owner_activity',
  'record_admin_activity','record_user_activity','create_chat_channel','add_chat_member','remove_chat_member',
  'delete_chat_message','list_chat_messages','list_chat_staff','staff_reorder_content','audit_content','audit_role','audit_chat_activity','audit_student_activity')
 loop
  assert not has_function_privilege('anon',r.oid,'EXECUTE'),'anon EXECUTE leak: '||r.proname;
 end loop;
 assert has_function_privilege('anon','public.check_answer(uuid,integer)','EXECUTE'),'guest check_answer broken';
 assert has_function_privilege('anon','public.score_guest_exam(uuid[],jsonb)','EXECUTE'),'guest scoring broken';
end $$;
set local role anon;
select pg_temp.denied('select public.list_owner_activity()');
reset role;
select set_config('request.jwt.claim.sub','a0340000-0000-0000-0000-000000000002',true);
set local role authenticated;
do $$ begin
 assert (select count(*) from public.activity_log)=0,'admin direct activity leak';
 perform pg_temp.denied('select public.list_owner_activity()');
 perform pg_temp.denied('select public.list_admin_activity()');
 perform pg_temp.denied('select public.set_user_role(''a0340000-0000-0000-0000-000000000003'',''admin'')');
 perform pg_temp.denied('select public.remove_user_from_site(''a0340000-0000-0000-0000-000000000003'')');
 assert (select count(*) from public.profiles)=1,'student directory widened for admins';
 assert (select count(*) from public.list_chat_staff())=3,'staff names inaccessible';
 perform pg_temp.denied('select public.record_admin_activity(''delete'',''subjects'',''a0340000-0000-0000-0000-000000000010'')');
 begin update public.question_banks set is_published=true where id='a0340000-0000-0000-0000-000000000031';
  raise exception 'empty bank published' using errcode='XX000'; exception when raise_exception then null; end;
 update public.question_banks set pdf_path=id::text||'/sample.pdf',is_published=true where id='a0340000-0000-0000-0000-000000000031';
 update public.question_banks set pdf_path=null where id='a0340000-0000-0000-0000-000000000031';
 assert not (select is_published from public.question_banks where id='a0340000-0000-0000-0000-000000000031'),'empty PDF bank stayed published';
 perform public.staff_reorder_content('questions',array['a0340000-0000-0000-0000-000000000041'::uuid,'a0340000-0000-0000-0000-000000000040'::uuid]);
 assert (select position from public.questions where id='a0340000-0000-0000-0000-000000000041')=0,'atomic reorder failed';
 perform pg_temp.denied('select public.staff_reorder_content(''questions'',array[''a0340000-0000-0000-0000-000000000040''::uuid])');
 perform pg_temp.denied('select public.staff_reorder_content(''questions'',array[''a0340000-0000-0000-0000-000000000040''::uuid,''a0340000-0000-0000-0000-000000000040''::uuid])');
 perform pg_temp.denied('select public.staff_reorder_content(''question_banks'',array[''a0340000-0000-0000-0000-000000000030''::uuid,''a0340000-0000-0000-0000-000000000032''::uuid])');
 assert (select position from public.questions where id='a0340000-0000-0000-0000-000000000041')=0,'failed reorder changed data';
 perform pg_temp.denied('select public.archive_questions(array[''a0340000-0000-0000-0000-000000000099''::uuid],true)');
end $$;
reset role;

-- Student events come from real DB mutations even if the browser recorder never runs.
select set_config('request.jwt.claim.sub','a0340000-0000-0000-0000-000000000003',true);
set local role authenticated;
do $$ declare a uuid; begin
 assert (select count(*) from public.activity_log)=0,'student activity leak';
 perform pg_temp.denied('select public.list_chat_staff()');
 perform pg_temp.denied('select public.create_chat_channel(''student channel'',null)');
 perform pg_temp.denied('select public.record_user_activity(''delete'',''subjects'',''a0340000-0000-0000-0000-000000000010'')');
 perform public.check_answer('a0340000-0000-0000-0000-000000000040',0);
 insert into public.bookmarks(user_id,question_id) values(auth.uid(),'a0340000-0000-0000-0000-000000000040');
 delete from public.bookmarks where question_id='a0340000-0000-0000-0000-000000000040';
 a:=(public.start_exam('a0340000-0000-0000-0000-000000000030')->>'attempt_id')::uuid;
 perform public.save_exam_answer(a,'a0340000-0000-0000-0000-000000000040',0);
 perform public.finish_exam(a);
end $$;
reset role;

-- Shared content attributed to the removed user remains; personal rows cascade.
select set_config('request.jwt.claim.sub','a0340000-0000-0000-0000-000000000004',true);
set local role authenticated;
select public.create_chat_channel('Former admin channel',null);
reset role;
insert into public.chat_messages(id,channel_id,user_id,body,attachment,created_at)
 select 'a0340000-0000-0000-0000-000000000050',c.id,'a0340000-0000-0000-0000-000000000004','Keep message',
 jsonb_build_object('path',c.id::text||'/a0340000-0000-0000-0000-000000000004/file.pdf','name','file.pdf','mime','application/pdf','size',10),now()
 from public.chat_channels c where c.name='Former admin channel';
insert into public.bookmarks(user_id,question_id) values('a0340000-0000-0000-0000-000000000004','a0340000-0000-0000-0000-000000000040');
insert into public.question_media(question_id,kind,path,alt,category,verified_by) values
 ('a0340000-0000-0000-0000-000000000040','question','a0340000-0000-0000-0000-000000000040/a0340000-0000-0000-0000-000000000060.webp','image','ECG','a0340000-0000-0000-0000-000000000004');
insert into public.focus_rooms(id,name,invite_code,created_by) values
 ('a0340000-0000-0000-0000-000000000070','Keep shared room','AUD034','a0340000-0000-0000-0000-000000000004');
insert into public.focus_room_members(room_id,user_id,role) values
 ('a0340000-0000-0000-0000-000000000070','a0340000-0000-0000-0000-000000000001','member');
insert into public.focus_sessions(room_id,created_by,duration_seconds,ends_at,status) values
 ('a0340000-0000-0000-0000-000000000070','a0340000-0000-0000-0000-000000000004',600,now()+interval '10 minutes','completed');
-- Equal-timestamp messages must not be skipped by the tuple cursor.
insert into public.chat_messages(channel_id,user_id,body,created_at)
 select c.id,'a0340000-0000-0000-0000-000000000002','History '||i,now() from public.chat_channels c cross join generate_series(1,205) i where c.name='Former admin channel';
insert into storage.objects(bucket_id,name)
 select 'chat-files',attachment->>'path' from public.chat_messages where id='a0340000-0000-0000-0000-000000000050';
select set_config('request.jwt.claim.sub','a0340000-0000-0000-0000-000000000002',true);
set local role authenticated;
do $$ declare c uuid; first_page uuid[]; next_page uuid[]; last_id uuid; last_at timestamptz; a jsonb; begin
 select id into c from public.chat_channels where name='Former admin channel';
 assert public.is_chat_member(c),'intentional all-staff chat access changed';
 assert not public.is_chat_member('a0340000-0000-0000-0000-000000000099'),'nonexistent chat authorized';
 select array_agg(m.id),min(m.created_at) into first_page,last_at from public.list_chat_messages(c,100) m;
 select m.id,m.created_at into last_id,last_at from public.list_chat_messages(c,100) m order by m.created_at,m.id limit 1;
 select array_agg(m.id) into next_page from public.list_chat_messages(c,100,last_at,last_id) m;
 assert cardinality(first_page)=100 and cardinality(next_page)=100 and not first_page&&next_page,'chat cursor skipped or duplicated timestamp-tied messages';
 begin insert into public.chat_messages(channel_id,user_id,body,attachment) values(c,auth.uid(),'',jsonb_build_object('path',c::text||'/a0340000-0000-0000-0000-000000000001/file.pdf','name','x','mime','application/pdf','size',10));
  raise exception 'forged attachment accepted' using errcode='XX000'; exception when check_violation then null; end;
 begin insert into public.chat_messages(channel_id,user_id,body) values(c,auth.uid(),repeat('x',10001));
  raise exception 'unbounded message accepted' using errcode='XX000'; exception when check_violation then null; end;
 -- Every staff member can clean a deleted message's attachment, not just the uploader.
 delete from storage.objects where bucket_id='chat-files';
 assert not exists(select 1 from storage.objects where bucket_id='chat-files'),'foreign attachment storage cleanup blocked';
end $$;
reset role;
select set_config('request.jwt.claim.sub','a0340000-0000-0000-0000-000000000001',true);
set local role authenticated;
do $$ declare before_count bigint; after_count bigint; c uuid; v_attachment jsonb; begin
 assert (select count(*) from public.activity_log)>0,'owner cannot read activity';
 assert exists(select 1 from public.list_owner_activity(500) l where l.actor_id='a0340000-0000-0000-0000-000000000003' and l.action='answer' and l.details->>'source'='database'),'trusted student answer absent';
 assert exists(select 1 from public.list_owner_activity(500) l where l.entity='quiz_attempts' and l.action='start'),'exam start absent';
 assert exists(select 1 from public.list_owner_activity(500) l where l.entity='quiz_attempts' and l.action='finish'),'exam finish absent';
 assert exists(select 1 from public.list_owner_activity(500) l where l.action='bookmark_add'),'bookmark add absent';
 assert exists(select 1 from public.list_owner_activity(500) l where l.action='bookmark_remove'),'bookmark remove absent';
 assert (select count(*) from public.list_owner_activity(10,null,'not-present'))=0,'server search ignored';
 assert (select count(*) from public.list_owner_activity(10,null,null,'insert','chat_messages'))=10,'server filter/page broken';
 assert exists(select 1 from public.list_owner_activity(10,null,'Former admin channel',null,'chat_channels')),'search cannot reach older history beyond the first page';
 assert (select max(l.id) from public.list_owner_activity(10,(select min(x.id) from public.list_owner_activity(10) x)) l)<(select min(x.id) from public.list_owner_activity(10) x),'activity cursor overlaps pages';
 select count(*) into before_count from public.activity_log;
 perform public.record_user_activity('answer','questions','a0340000-0000-0000-0000-000000000040');
 select count(*) into after_count from public.activity_log;
 assert before_count=after_count,'legacy recorder duplicated trusted event';
 perform pg_temp.denied('select public.set_user_role(''a0340000-0000-0000-0000-000000000099'',''admin'')');
 perform pg_temp.denied('select public.set_user_role(''a0340000-0000-0000-0000-000000000001'',''student'')');
 perform pg_temp.denied('select public.remove_user_from_site(''a0340000-0000-0000-0000-000000000099'')');
 perform pg_temp.denied('select public.remove_user_from_site(''a0340000-0000-0000-0000-000000000001'')');
 perform public.set_user_role('a0340000-0000-0000-0000-000000000004','student');
 perform public.remove_user_from_site('a0340000-0000-0000-0000-000000000004');
 assert not exists(select 1 from public.profiles where id='a0340000-0000-0000-0000-000000000004'),'profile not removed';
 assert exists(select 1 from public.chat_channels where name='Former admin channel' and created_by is null),'shared channel lost';
 assert exists(select 1 from public.chat_messages where id='a0340000-0000-0000-0000-000000000050' and user_id is null),'shared message lost';
 assert exists(select 1 from public.question_media where verified_by is null),'verified media lost';
 assert exists(select 1 from public.focus_rooms where name='Keep shared room' and created_by is null),'shared room lost';
 assert exists(select 1 from public.focus_sessions where room_id='a0340000-0000-0000-0000-000000000070' and created_by is null),'shared focus history lost';
 assert exists(select 1 from public.list_owner_activity(500) l where l.actor_email='removed@example.test' and l.actor_role='admin' and l.action='insert' and l.entity='chat_channels'),'historical actor identity/role lost';
 select id into c from public.chat_channels where name='Former admin channel';
 v_attachment:=public.delete_chat_message('a0340000-0000-0000-0000-000000000050');
 assert v_attachment->>'name'='file.pdf','delete RPC did not return trusted attachment metadata';
 assert exists(select 1 from public.list_owner_activity(500) l where l.entity='chat_messages' and l.action='delete' and l.details->>'channel_id'=c::text),'deleted message direct-link metadata lost';
 perform public.archive_questions(array['a0340000-0000-0000-0000-000000000040'::uuid,'a0340000-0000-0000-0000-000000000041'::uuid],true);
 assert not (select is_published from public.question_banks where id='a0340000-0000-0000-0000-000000000030'),'last-question archive left an empty published bank';

end $$;
reset role;
do $$ begin assert exists(select 1 from public.progress where question_id='a0340000-0000-0000-0000-000000000040'),'archival deleted progress'; end $$;
rollback;
