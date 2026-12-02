-- MED26: fresh RPC name to avoid stale PostgREST schema cache on the owner activity page.
create or replace function public.list_owner_activity(p_limit integer default 100)
returns table (id bigint, actor_id uuid, actor_name text, actor_email text, action text, entity text, entity_id uuid, entity_label text, severity text, details jsonb, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
 if not public.is_owner() then raise exception 'owner only' using errcode = '42501'; end if;
 return query
 select a.id,a.actor_id,p.full_name,p.email,a.action,a.entity,a.entity_id,
   coalesce(nullif(a.details->>'label',''), case a.entity
     when 'subjects' then (select s.title from public.subjects s where s.id=a.entity_id)
     when 'lessons' then (select l.title from public.lessons l where l.id=a.entity_id)
     when 'question_banks' then (select b.title from public.question_banks b where b.id=a.entity_id)
     when 'questions' then (select left(q.body,140) from public.questions q where q.id=a.entity_id)
     when 'profiles' then (select coalesce(pr.full_name,pr.email) from public.profiles pr where pr.id=a.entity_id)
     when 'chat_channels' then (select c.name from public.chat_channels c where c.id=a.entity_id)
     when 'chat_messages' then (select left(m.body,140) from public.chat_messages m where m.id=a.entity_id)
     else null end),
   case when a.action in ('delete','archive','role:admin','role:student') then 'high' when a.action in ('update','unpublish','view') then 'medium' else 'low' end,
   a.details,a.created_at
 from public.activity_log a left join public.profiles p on p.id=a.actor_id
 order by a.id desc limit least(greatest(coalesce(p_limit,100),1),500);
end $$;
grant execute on function public.list_owner_activity(integer) to authenticated;
