-- MED26 0034: additive admin/chat/activity audit fixes. No users/content are deleted.
begin;

-- Owner-only at the table boundary too, not just in the UI/RPC. The restrictive
-- policy also protects against an old permissive policy left in a deployed DB.
drop policy if exists activity_staff on public.activity_log;
create policy activity_owner_read on public.activity_log for select to authenticated using (public.is_owner());
create policy activity_owner_boundary on public.activity_log as restrictive for select to authenticated using (public.is_owner());
revoke all on public.activity_log from anon;

-- New events retain the actor's identity/role at event time, even after deletion
-- or demotion. Old events use the current profile as a best-effort fallback.
alter table public.activity_log add column actor_name_snapshot text;
alter table public.activity_log add column actor_email_snapshot text;
alter table public.activity_log add column actor_role_snapshot text;
create function public.snapshot_activity_actor() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 select p.full_name,p.email,p.role::text
 into new.actor_name_snapshot,new.actor_email_snapshot,new.actor_role_snapshot
 from public.profiles p where p.id=new.actor_id;
 return new;
end $$;
create trigger activity_actor_snapshot before insert on public.activity_log
 for each row execute function public.snapshot_activity_actor();

-- Keep changes and parent IDs, including after the source row is deleted.
create or replace function public.audit_content() returns trigger
language plpgsql security definer set search_path='' as $$
declare oldj jsonb; newj jsonb; rowj jsonb; changes jsonb; v_action text; v_id uuid; v_bank uuid;
begin
 oldj:=case when TG_OP<>'INSERT' then to_jsonb(old) else '{}'::jsonb end;
 newj:=case when TG_OP<>'DELETE' then to_jsonb(new) else '{}'::jsonb end;
 rowj:=case when TG_OP='DELETE' then oldj else newj end;
 v_action:=lower(TG_OP);
 if TG_OP='UPDATE' and newj->'is_published' is distinct from oldj->'is_published' then
  v_action:=case when (newj->>'is_published')::boolean then 'publish' else 'unpublish' end;
 end if;
 if TG_OP='UPDATE' and newj->'archived_at' is distinct from oldj->'archived_at' then
  v_action:=case when newj->>'archived_at' is null then 'restore' else 'archive' end;
 end if;
 v_id:=coalesce((rowj->>'id')::uuid,(rowj->>'question_id')::uuid);
 v_bank:=case when TG_TABLE_NAME='question_banks' then v_id else (rowj->>'bank_id')::uuid end;
 if v_bank is null and rowj->>'question_id' is not null then
  select q.bank_id into v_bank from public.questions q where q.id=(rowj->>'question_id')::uuid;
 end if;
 if TG_OP='UPDATE' then
  select coalesce(jsonb_object_agg(n.key,jsonb_build_object('before',oldj->n.key,'after',n.value)),'{}'::jsonb)
  into changes from jsonb_each(newj) n where n.key<>'updated_at' and n.value is distinct from oldj->n.key;
 else changes:='{}'::jsonb; end if;
 insert into public.activity_log(actor_id,action,entity,entity_id,details)
 values(auth.uid(),v_action,TG_TABLE_NAME,v_id,jsonb_strip_nulls(jsonb_build_object(
  'source','database','operation',lower(TG_OP),'label',left(coalesce(rowj->>'title',rowj->>'name',rowj->>'body',rowj->>'front',rowj->>'full_name',rowj->>'email'),140),
  'bank_id',v_bank,'lesson_id',rowj->>'lesson_id','subject_id',rowj->>'subject_id',
  'question_id',rowj->>'question_id','deck_id',rowj->>'deck_id','changes',changes)));
 return coalesce(new,old);
end $$;
create or replace function public.audit_chat_activity() returns trigger
language plpgsql security definer set search_path='' as $$
declare rowj jsonb; v_label text;
begin
 rowj:=case when TG_OP='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 v_label:=coalesce(rowj->>'name',nullif(rowj->>'body',''),rowj->'attachment'->>'name');
 if TG_TABLE_NAME='chat_channel_members' then select coalesce(p.full_name,p.email) into v_label from public.profiles p where p.id=(rowj->>'user_id')::uuid; end if;
 insert into public.activity_log(actor_id,action,entity,entity_id,details)
 values(auth.uid(),lower(TG_OP),TG_TABLE_NAME,coalesce((rowj->>'id')::uuid,(rowj->>'user_id')::uuid),
 jsonb_strip_nulls(jsonb_build_object('source','database','label',left(v_label,140),
 'channel_id',case when TG_TABLE_NAME='chat_channels' then rowj->>'id' else rowj->>'channel_id' end,
 'user_id',rowj->>'user_id','attachment',rowj->'attachment')));
 return coalesce(new,old);
end $$;
create or replace function public.audit_profile_delete() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.role<>'owner' and auth.uid() is not null then
  insert into public.activity_log(actor_id,action,entity,entity_id,details)
  values(auth.uid(),'delete','profiles',old.id,jsonb_build_object('source','database','label',coalesce(old.full_name,old.email),'previous_role',old.role));
 end if;
 return old;
end $$;
create or replace function public.audit_role() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.role is distinct from new.role then
  insert into public.activity_log(actor_id,action,entity,entity_id,details)
  values(auth.uid(),'role:'||new.role::text,'profiles',new.id,jsonb_build_object('source','database','label',coalesce(new.full_name,new.email),'previous_role',old.role,'new_role',new.role));
 end if;
 return new;
end $$;

-- Trusted student events are emitted by DB mutations, not optional browser calls.
create function public.audit_student_activity() returns trigger
language plpgsql security definer set search_path='' as $$
declare rowj jsonb; oldj jsonb; v_action text; v_entity text; v_id uuid; v_bank uuid; v_details jsonb;
begin
 rowj:=case when TG_OP='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 if rowj->>'user_id' is null or not exists(select 1 from public.profiles p where p.id=(rowj->>'user_id')::uuid) then return coalesce(new,old); end if;
 oldj:=case when TG_OP='UPDATE' then to_jsonb(old) else '{}'::jsonb end;
 if TG_TABLE_NAME='learning_events' then v_action:='answer'; v_entity:='questions'; v_id:=(rowj->>'question_id')::uuid;
 elsif TG_TABLE_NAME='bookmarks' then
  v_action:=case when TG_OP='DELETE' then 'bookmark_remove' else 'bookmark_add' end;
  v_entity:='questions'; v_id:=(rowj->>'question_id')::uuid;
 else
  v_entity:='quiz_attempts'; v_id:=(rowj->>'id')::uuid;
  if TG_OP='INSERT' then v_action:='start';
  elsif rowj->>'status' is distinct from oldj->>'status' then v_action:='finish';
  elsif rowj->'answers' is distinct from oldj->'answers' then v_action:='answer';
  else return new; end if;
 end if;
 v_bank:=(rowj->>'bank_id')::uuid;
 if v_bank is null then select q.bank_id into v_bank from public.questions q where q.id=v_id; end if;
 v_details:=jsonb_strip_nulls(jsonb_build_object('source','database','bank_id',v_bank,
  'label',case when v_entity='questions' then (select left(q.body,140) from public.questions q where q.id=v_id) else (select b.title from public.question_banks b where b.id=v_bank) end,
  'is_correct',rowj->'is_correct','mode',rowj->>'mode','status',rowj->>'status',
  'abandoned',rowj->'abandoned','score',rowj->'score','total',rowj->'total'));
 if TG_TABLE_NAME='quiz_attempts' and v_action='answer' then
  v_details:=v_details||jsonb_build_object('answers_changed',coalesce((
   select jsonb_object_agg(n.key,n.value) from jsonb_each(rowj->'answers') n
   where n.value is distinct from oldj->'answers'->n.key),'{}'::jsonb));
 end if;
 insert into public.activity_log(actor_id,action,entity,entity_id,details)
 values((rowj->>'user_id')::uuid,v_action,v_entity,v_id,v_details);
 return coalesce(new,old);
end $$;
create trigger learning_activity_audit after insert on public.learning_events for each row execute function public.audit_student_activity();
create trigger exam_activity_audit after insert or update on public.quiz_attempts for each row execute function public.audit_student_activity();
create trigger bookmark_activity_audit after insert or delete on public.bookmarks for each row execute function public.audit_student_activity();
create trigger profile_display_activity_audit after update of full_name,avatar_url on public.profiles for each row execute function public.audit_content();

-- Compatibility for old clients; they must not forge admin events or duplicate
-- the authoritative events above. Authenticated profile required; no log writes.
create or replace function public.record_user_activity(p_action text,p_entity text,p_entity_id uuid default null,p_details jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
 if public.current_app_role() is null then raise exception 'unauthorized' using errcode='42501'; end if;
 if not ((p_entity='questions' and p_action in ('answer','bookmark_add','bookmark_remove'))
  or (p_entity='quiz_attempts' and p_action in ('start','answer','finish'))) then
  raise exception 'invalid activity' using errcode='22023';
 end if;
end $$;
create or replace function public.record_admin_activity(p_action text,p_entity text,p_entity_id uuid default null,p_details jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_staff() then raise exception 'staff only' using errcode='42501'; end if;
 -- The only client-emitted admin event is viewing a report. Mutations are audited by triggers.
 if p_action is distinct from 'view' or p_entity is distinct from 'question_reports'
  or not exists(select 1 from public.question_reports r where r.id=p_entity_id) then
  raise exception 'invalid activity' using errcode='22023';
 end if;
 if jsonb_typeof(coalesce(p_details,'{}'::jsonb))<>'object' or octet_length(coalesce(p_details,'{}'::jsonb)::text)>4096 then
  raise exception 'invalid activity details' using errcode='22023';
 end if;
 insert into public.activity_log(actor_id,action,entity,entity_id,details)
 values(auth.uid(),p_action,p_entity,p_entity_id,coalesce(p_details,'{}'::jsonb)||jsonb_build_object('source','client'));
end $$;

-- Search all retained history and page with a stable ID cursor (no OFFSET drift).
drop function public.list_owner_activity(integer);
create function public.list_owner_activity(
 p_limit integer default 100,p_before_id bigint default null,p_search text default null,
 p_action text default null,p_entity text default null,p_severity text default null)
returns table(id bigint,actor_id uuid,actor_name text,actor_email text,actor_role text,action text,entity text,
 entity_id uuid,entity_label text,severity text,details jsonb,created_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_owner() then raise exception 'owner only' using errcode='42501'; end if;
 return query
 with enriched as (
  select a.id,a.actor_id,coalesce(a.actor_name_snapshot,p.full_name) actor_name,
   coalesce(a.actor_email_snapshot,p.email) actor_email,coalesce(a.actor_role_snapshot,p.role::text) actor_role,
   a.action,a.entity,a.entity_id,
   coalesce(nullif(a.details->>'label',''),case a.entity
    when 'subjects' then (select s.title from public.subjects s where s.id=a.entity_id)
    when 'lessons' then (select l.title from public.lessons l where l.id=a.entity_id)
    when 'question_banks' then (select b.title from public.question_banks b where b.id=a.entity_id)
    when 'questions' then (select left(q.body,140) from public.questions q where q.id=a.entity_id)
    when 'profiles' then (select coalesce(pr.full_name,pr.email) from public.profiles pr where pr.id=a.entity_id)
    when 'chat_channels' then (select c.name from public.chat_channels c where c.id=a.entity_id)
    when 'chat_messages' then (select left(m.body,140) from public.chat_messages m where m.id=a.entity_id)
    else null end) entity_label,
   case when a.action in ('delete','archive','role:admin','role:student','import:replace') then 'high'
    when a.action in ('update','unpublish','view') then 'medium' else 'low' end severity,
   -- Resolve older rows' parent IDs when their source still exists.
   jsonb_strip_nulls(jsonb_build_object('bank_id',case
    when a.entity='questions' then (select q.bank_id from public.questions q where q.id=a.entity_id)
    when a.entity='quiz_attempts' then (select q.bank_id from public.quiz_attempts q where q.id=a.entity_id)
    when a.entity='question_reports' then (select q.bank_id from public.question_reports r join public.questions q on q.id=r.question_id where r.id=a.entity_id)
    else null end,'channel_id',case when a.entity='chat_messages' then (select m.channel_id from public.chat_messages m where m.id=a.entity_id) else null end))||a.details details,
   a.created_at
  from public.activity_log a left join public.profiles p on p.id=a.actor_id
  where p_before_id is null or a.id<p_before_id
 )
 select e.* from enriched e
 where (nullif(p_action,'') is null or e.action=p_action)
  and (nullif(p_entity,'') is null or e.entity=p_entity)
  and (nullif(p_severity,'') is null or e.severity=p_severity)
  and (nullif(btrim(p_search),'') is null or strpos(lower(concat_ws(' ',e.actor_name,e.actor_email,e.action,e.entity,e.entity_label,e.entity_id::text)),lower(left(btrim(p_search),200)))>0)
 order by e.id desc limit least(greatest(coalesce(p_limit,100),1),500);
end $$;

-- Admins need the staff directory for chat, not the complete student directory.
create function public.list_chat_staff() returns table(id uuid,email text,full_name text,role public.user_role)
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_staff() then raise exception 'staff only' using errcode='42501'; end if;
 return query select p.id,p.email,p.full_name,p.role from public.profiles p where p.role in ('owner','admin') order by p.created_at,p.id;
end $$;

-- Preserve the intentional 0016 all-staff channel access, but no archived or
-- nonexistent channel should authorize a message or a storage upload.
create or replace function public.is_chat_member(p_channel uuid,p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path='' as $$
 select public.is_staff() and exists(select 1 from public.chat_channels c where c.id=p_channel and c.archived_at is null);
$$;
drop policy if exists chat_files_delete on storage.objects;
create policy chat_files_delete on storage.objects for delete to authenticated
 using(bucket_id='chat-files' and public.is_staff());

-- Validate new messages at the DB boundary and bind attachment metadata to the
-- real sender/channel. NOT VALID preserves legacy rows without scanning them.
create function public.valid_chat_attachment(p_attachment jsonb,p_channel uuid,p_user uuid)
returns boolean language sql immutable set search_path='' as $$
 select p_attachment is null or coalesce(
  jsonb_typeof(p_attachment)='object'
  and jsonb_typeof(p_attachment->'path')='string'
  and left(p_attachment->>'path',length(p_channel::text||'/'))=p_channel::text||'/'
  and (p_user is null or left(p_attachment->>'path',length(p_channel::text||'/'||p_user::text||'/'))=p_channel::text||'/'||p_user::text||'/')
  and (p_attachment->>'path') !~ '(^|/)\.\.(/|$)'
  and jsonb_typeof(p_attachment->'name')='string' and length(p_attachment->>'name') between 1 and 255
  and jsonb_typeof(p_attachment->'mime')='string' and length(p_attachment->>'mime') between 1 and 255
  and jsonb_typeof(p_attachment->'size')='number'
  and (p_attachment->>'size')::numeric between 1 and 26214400
  and (p_attachment->>'size')::numeric=trunc((p_attachment->>'size')::numeric),false);
$$;
alter table public.chat_messages add constraint chat_message_bounded check(user_id is null or (length(body)<=10000 and public.valid_chat_attachment(attachment,channel_id,user_id))) not valid;

-- Stable tuple cursor also handles multiple messages with identical timestamps.
create function public.list_chat_messages(p_channel uuid,p_limit integer default 100,p_before_created_at timestamptz default null,p_before_id uuid default null)
returns table(id uuid,channel_id uuid,user_id uuid,body text,attachment jsonb,created_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_chat_member(p_channel) then raise exception 'staff only or channel unavailable' using errcode='42501'; end if;
 if (p_before_created_at is null)<>(p_before_id is null) then raise exception 'invalid cursor' using errcode='22023'; end if;
 return query select m.id,m.channel_id,m.user_id,m.body,m.attachment,m.created_at from public.chat_messages m
 where m.channel_id=p_channel and (p_before_created_at is null or (m.created_at,m.id)<(p_before_created_at,p_before_id))
 order by m.created_at desc,m.id desc limit least(greatest(coalesce(p_limit,100),1),500);
end $$;
drop function public.delete_chat_message(uuid);
create function public.delete_chat_message(p_message uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_attachment jsonb;
begin
 if not public.is_staff() then raise exception 'staff only' using errcode='42501'; end if;
 delete from public.chat_messages where id=p_message returning attachment into v_attachment;
 if not found then raise exception 'message not found' using errcode='P0002'; end if;
 return v_attachment;
end $$;

-- Attribution references must not prevent owner removal or cascade-delete shared
-- content. Nullable historical author IDs retain the content and other users.
-- The focus/media attribution FKs are included only as dependencies of the admin
-- remove-user operation; no focus workflow or content rows are changed here.
do $$ declare r record;
begin
 for r in
  select con.conname,c.relname,a.attname from pg_constraint con
  join pg_class c on c.oid=con.conrelid join pg_namespace n on n.oid=c.relnamespace
  join pg_attribute a on a.attrelid=c.oid and a.attnum=con.conkey[1]
  where con.contype='f' and con.confrelid='public.profiles'::regclass and n.nspname='public'
   and array_length(con.conkey,1)=1 and con.confdeltype='a'
   and (c.relname,a.attname) in (('chat_channels','created_by'),('chat_channel_members','added_by'),
    ('chat_messages','user_id'),('question_reports','resolved_by'),('question_media','verified_by'),
    ('focus_rooms','created_by'),('focus_sessions','created_by'))
 loop
  execute format('alter table public.%I alter column %I drop not null',r.relname,r.attname);
  execute format('alter table public.%I drop constraint %I',r.relname,r.conname);
  execute format('alter table public.%I add constraint %I foreign key (%I) references public.profiles(id) on delete set null not valid',r.relname,r.conname,r.attname);
 end loop;
end $$;
create or replace function public.remove_user_from_site(target_user uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_owner() then raise exception 'only the owner can remove users' using errcode='42501'; end if;
 if target_user=auth.uid() or exists(select 1 from public.profiles p where p.id=target_user and p.role='owner') then
  raise exception 'the owner cannot be removed' using errcode='42501';
 end if;
 delete from public.profiles where id=target_user;
 if not found then raise exception 'user not found' using errcode='P0002'; end if;
end $$;
create or replace function public.set_user_role(target_user uuid,new_role public.user_role)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_owner() then raise exception 'only the owner can change roles' using errcode='42501'; end if;
 if new_role is null or new_role='owner' or target_user=auth.uid() then raise exception 'invalid role change' using errcode='42501'; end if;
 update public.profiles set role=new_role where id=target_user and role<>'owner';
 if not found then raise exception 'user not found' using errcode='P0002'; end if;
end $$;

create or replace function public.archive_questions(p_ids uuid[],p_archive boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_staff() then raise exception 'staff required' using errcode='42501'; end if;
 if p_archive is null or coalesce(cardinality(p_ids),0) not between 1 and 1000
  or exists(select 1 from unnest(p_ids) i where i is null)
  or (select count(distinct i) from unnest(p_ids) i)<>cardinality(p_ids) then raise exception 'invalid selection' using errcode='22023'; end if;
 perform q.id from public.questions q where q.id=any(p_ids) order by q.id for update;
 if (select count(*) from public.questions q where q.id=any(p_ids))<>cardinality(p_ids) then raise exception 'question not found' using errcode='P0002'; end if;
 if exists(select 1 from public.quiz_attempts a where a.status='in_progress' and a.question_ids&&p_ids) then raise exception 'questions are used by an open exam'; end if;
 update public.questions set archived_at=case when p_archive then now() else null end where id=any(p_ids);
end $$;

-- Publication validation is not a client-only rule. Existing legacy rows are not
-- touched. Removing the only PDF automatically makes an empty bank a draft.
create function public.guard_bank_publication() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then return new; end if;
 if new.is_published and new.pdf_path is null and not exists(select 1 from public.questions q where q.bank_id=new.id and q.archived_at is null) then
  if TG_OP='UPDATE' and old.is_published and old.pdf_path is not null and new.pdf_path is null then new.is_published:=false;
  elsif TG_OP='INSERT' or not old.is_published then raise exception 'add a question or PDF before publishing' using errcode='P0001';
  end if;
 end if;
 return new;
end $$;
create trigger guard_bank_publication before insert or update of is_published,pdf_path on public.question_banks
 for each row execute function public.guard_bank_publication();

create function public.unpublish_empty_question_bank() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_bank uuid;
begin
 v_bank:=old.bank_id;
 update public.question_banks b set is_published=false where b.id=v_bank and b.is_published and b.pdf_path is null
  and not exists(select 1 from public.questions q where q.bank_id=v_bank and q.archived_at is null);
 return coalesce(new,old);
end $$;
create trigger unpublish_empty_question_bank after delete or update of archived_at on public.questions
 for each row execute function public.unpublish_empty_question_bank();

-- Reorder one complete sibling scope atomically, rather than N independent HTTP
-- writes that can leave a partially reordered list after a network/RLS failure.
create function public.staff_reorder_content(p_table text,p_ids uuid[])
returns void language plpgsql security definer set search_path='' as $$
declare v_parent text; v_scope uuid; v_count integer; v_column text;
begin
 if not public.is_staff() then raise exception 'staff only' using errcode='42501'; end if;
 if p_table not in ('subjects','lessons','question_banks','questions') or p_table is null
  or coalesce(cardinality(p_ids),0) not between 1 and 10000
  or exists(select 1 from unnest(p_ids) i where i is null)
  or (select count(distinct i) from unnest(p_ids) i)<>cardinality(p_ids) then raise exception 'invalid order' using errcode='22023'; end if;
 v_parent:=case p_table when 'lessons' then 'subject_id' when 'question_banks' then 'lesson_id' when 'questions' then 'bank_id' else null end;
 v_column:=case when p_table='questions' then 'position' else 'sort_order' end;
 -- Serializes reorder requests for this table. Scope rows are also locked below.
 perform pg_advisory_xact_lock(hashtextextended('admin-order:'||p_table,0));
 if v_parent is null then
  perform id from public.subjects order by id for update;
  select count(*) into v_count from public.subjects;
 else
  execute format('select %I from public.%I where id=$1',v_parent,p_table) into v_scope using p_ids[1];
  if v_scope is null then raise exception 'item not found' using errcode='P0002'; end if;
  execute format('select id from public.%I where %I=$1 order by id for update',p_table,v_parent) using v_scope;
  execute format('select count(*) from public.%I where %I=$1',p_table,v_parent) into v_count using v_scope;
 end if;
 if v_count<>cardinality(p_ids) then raise exception 'order changed; reload the complete list' using errcode='22023'; end if;
 if v_parent is null then
  select count(*) into v_count from public.subjects where id=any(p_ids);
 else
  execute format('select count(*) from public.%I where %I=$1 and id=any($2)',p_table,v_parent) into v_count using v_scope,p_ids;
 end if;
 if v_count<>cardinality(p_ids) then raise exception 'invalid order scope' using errcode='22023'; end if;
 execute format('update public.%I t set %I=x.ord-1 from unnest($1) with ordinality x(id,ord) where t.id=x.id and t.%I is distinct from x.ord-1',p_table,v_column,v_column) using p_ids;
end $$;

-- Remove PUBLIC's default EXECUTE for administrative APIs and internal triggers.
-- Preserve deliberately public guest quiz/catalog helpers (not listed here).
revoke execute on function public.snapshot_activity_actor(),public.audit_content(),public.audit_chat_activity(),public.audit_profile_delete(),public.audit_role(),public.audit_student_activity(),public.guard_bank_publication(),public.unpublish_empty_question_bank() from public,anon,authenticated;
revoke execute on function public.set_user_role(uuid,public.user_role),public.remove_user_from_site(uuid),
 public.list_admin_activity(integer),public.list_owner_activity(integer,bigint,text,text,text,text),
 public.record_admin_activity(text,text,uuid,jsonb),public.record_user_activity(text,text,uuid,jsonb),
 public.create_chat_channel(text,text),public.add_chat_member(uuid,uuid),public.remove_chat_member(uuid,uuid),
 public.delete_chat_message(uuid),public.is_chat_member(uuid,uuid),public.is_chat_owner(uuid,uuid),
 public.list_chat_messages(uuid,integer,timestamptz,uuid),public.list_chat_staff(),public.staff_reorder_content(text,uuid[]),public.valid_chat_attachment(jsonb,uuid,uuid),
 public.archive_questions(uuid[],boolean),public.staff_overview(),public.staff_list_questions(uuid),
 public.staff_save_question(uuid,uuid,text,jsonb,integer,text),public.replace_bank_questions(uuid,jsonb,text) from public,anon;
grant execute on function public.set_user_role(uuid,public.user_role),public.remove_user_from_site(uuid),
 public.list_admin_activity(integer),public.list_owner_activity(integer,bigint,text,text,text,text),
 public.record_admin_activity(text,text,uuid,jsonb),public.record_user_activity(text,text,uuid,jsonb),
 public.create_chat_channel(text,text),public.add_chat_member(uuid,uuid),public.remove_chat_member(uuid,uuid),
 public.delete_chat_message(uuid),public.is_chat_member(uuid,uuid),public.is_chat_owner(uuid,uuid),
 public.list_chat_messages(uuid,integer,timestamptz,uuid),public.list_chat_staff(),public.staff_reorder_content(text,uuid[]),public.valid_chat_attachment(jsonb,uuid,uuid),
 public.archive_questions(uuid[],boolean),public.staff_overview(),public.staff_list_questions(uuid),
 public.staff_save_question(uuid,uuid,text,jsonb,integer,text),public.replace_bank_questions(uuid,jsonb,text) to authenticated;
notify pgrst,'reload schema';
commit;
