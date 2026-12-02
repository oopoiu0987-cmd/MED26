-- MED26: owner-only activity center metadata.
create or replace function public.audit_content() returns trigger language plpgsql security definer set search_path='' as $$
declare oldj jsonb; newj jsonb; v_action text; v_label text;
begin
 oldj:=case when TG_OP<>'INSERT' then to_jsonb(old) end;
 newj:=case when TG_OP<>'DELETE' then to_jsonb(new) end;
 v_action:=lower(TG_OP);
 if TG_OP='UPDATE' and newj->'is_published' is distinct from oldj->'is_published' then v_action:=case when (newj->>'is_published')::boolean then 'publish' else 'unpublish' end; end if;
 if TG_OP='UPDATE' and newj->'archived_at' is distinct from oldj->'archived_at' then v_action:=case when newj->>'archived_at' is null then 'restore' else 'archive' end; end if;
 v_label:=left(coalesce(newj->>'title', oldj->>'title', newj->>'name', oldj->>'name', newj->>'body', oldj->>'body'), 140);
 insert into public.activity_log(actor_id,action,entity,entity_id,details)
 values(auth.uid(),v_action,TG_TABLE_NAME,coalesce((newj->>'id')::uuid,(oldj->>'id')::uuid,(newj->>'question_id')::uuid,(oldj->>'question_id')::uuid),jsonb_build_object('operation',lower(TG_OP),'label',v_label));
 return coalesce(new,old);
end $$;

create or replace function public.audit_chat_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_row jsonb; v_label text;
begin
 v_row:=case when TG_OP='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 v_id:=coalesce((v_row->>'id')::uuid,(v_row->>'user_id')::uuid);
 v_label:=left(coalesce(v_row->>'name',v_row->>'body'),140);
 insert into public.activity_log(actor_id,action,entity,entity_id,details)
 values(auth.uid(),lower(TG_OP),TG_TABLE_NAME,v_id,jsonb_build_object('source','chat','label',v_label));
 return coalesce(new,old);
end $$;

drop function if exists public.list_admin_activity(integer);
create function public.list_admin_activity(p_limit integer default 100)
returns table (id bigint, actor_id uuid, actor_name text, actor_email text, action text, entity text, entity_id uuid, entity_label text, severity text, details jsonb, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
 if not public.is_owner() then raise exception 'owner only' using errcode = '42501'; end if;
 return query
 select a.id,a.actor_id,p.full_name,p.email,a.action,a.entity,a.entity_id,
   coalesce(nullif(a.details->>'label',''),
     case a.entity
       when 'subjects' then (select s.title from public.subjects s where s.id=a.entity_id)
       when 'lessons' then (select l.title from public.lessons l where l.id=a.entity_id)
       when 'question_banks' then (select b.title from public.question_banks b where b.id=a.entity_id)
       when 'questions' then (select left(q.body,140) from public.questions q where q.id=a.entity_id)
       when 'profiles' then (select coalesce(pr.full_name,pr.email) from public.profiles pr where pr.id=a.entity_id)
       when 'chat_channels' then (select c.name from public.chat_channels c where c.id=a.entity_id)
       when 'chat_messages' then (select left(m.body,140) from public.chat_messages m where m.id=a.entity_id)
       else null
     end),
   case when a.action in ('delete','archive','role:admin','role:student') then 'high' when a.action in ('update','unpublish','view') then 'medium' else 'low' end,
   a.details,a.created_at
 from public.activity_log a left join public.profiles p on p.id=a.actor_id
 order by a.id desc limit least(greatest(coalesce(p_limit,100),1),500);
end $$;
grant execute on function public.list_admin_activity(integer) to authenticated;
