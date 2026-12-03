-- MED26: owner-only activity center now includes authenticated student activity.
create or replace function public.record_user_activity(
  p_action text,
  p_entity text,
  p_entity_id uuid default null,
  p_details jsonb default '{}'::jsonb
)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if char_length(trim(coalesce(p_action, ''))) not between 1 and 80
     or char_length(trim(coalesce(p_entity, ''))) not between 1 and 80 then
    raise exception 'invalid activity';
  end if;
  insert into public.activity_log(actor_id, action, entity, entity_id, details)
  values (auth.uid(), trim(p_action), trim(p_entity), p_entity_id, coalesce(p_details, '{}'::jsonb));
end $$;

grant execute on function public.record_user_activity(text, text, uuid, jsonb) to authenticated;

drop function if exists public.list_owner_activity(integer);
create function public.list_owner_activity(p_limit integer default 100)
returns table (
  id bigint, actor_id uuid, actor_name text, actor_email text, actor_role text,
  action text, entity text, entity_id uuid, entity_label text, severity text,
  details jsonb, created_at timestamptz
)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then raise exception 'owner only' using errcode = '42501'; end if;
  return query
  select a.id, a.actor_id, p.full_name, p.email, p.role::text, a.action, a.entity, a.entity_id,
    coalesce(nullif(a.details->>'label',''), case a.entity
      when 'subjects' then (select s.title from public.subjects s where s.id=a.entity_id)
      when 'lessons' then (select l.title from public.lessons l where l.id=a.entity_id)
      when 'question_banks' then (select b.title from public.question_banks b where b.id=a.entity_id)
      when 'questions' then (select left(q.body,140) from public.questions q where q.id=a.entity_id)
      when 'profiles' then (select coalesce(pr.full_name,pr.email) from public.profiles pr where pr.id=a.entity_id)
      when 'chat_channels' then (select c.name from public.chat_channels c where c.id=a.entity_id)
      when 'chat_messages' then (select left(m.body,140) from public.chat_messages m where m.id=a.entity_id)
      else null end),
    case when a.action in ('delete','archive','role:admin','role:student') then 'high'
         when a.action in ('update','unpublish','view') then 'medium' else 'low' end,
    a.details, a.created_at
  from public.activity_log a left join public.profiles p on p.id=a.actor_id
  order by a.id desc limit least(greatest(coalesce(p_limit,100),1),500);
end $$;

grant execute on function public.list_owner_activity(integer) to authenticated;
