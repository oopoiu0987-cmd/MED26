-- MED26: complete staff activity feed.
alter table public.activity_log add column if not exists details jsonb not null default '{}'::jsonb;

create or replace function public.record_admin_activity(
  p_action text,
  p_entity text,
  p_entity_id uuid default null,
  p_details jsonb default '{}'::jsonb
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  if char_length(trim(coalesce(p_action, ''))) not between 1 and 80
     or char_length(trim(coalesce(p_entity, ''))) not between 1 and 80 then
    raise exception 'invalid activity';
  end if;
  insert into public.activity_log(actor_id, action, entity, entity_id, details)
  values (auth.uid(), trim(p_action), trim(p_entity), p_entity_id, coalesce(p_details, '{}'::jsonb));
end;
$$;

grant execute on function public.record_admin_activity(text, text, uuid, jsonb) to authenticated;

create or replace function public.list_admin_activity(p_limit integer default 100)
returns table (
  id bigint,
  actor_id uuid,
  actor_name text,
  actor_email text,
  action text,
  entity text,
  entity_id uuid,
  details jsonb,
  created_at timestamptz
)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  return query
    select a.id, a.actor_id, p.full_name, p.email, a.action, a.entity,
           a.entity_id, a.details, a.created_at
      from public.activity_log a
      left join public.profiles p on p.id = a.actor_id
     order by a.id desc
     limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

grant execute on function public.list_admin_activity(integer) to authenticated;

create or replace function public.audit_chat_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  v_id := coalesce((case when TG_OP <> 'DELETE' then to_jsonb(new) else null end ->> 'id')::uuid,
                   (case when TG_OP <> 'INSERT' then to_jsonb(old) else null end ->> 'id')::uuid,
                   (case when TG_OP <> 'DELETE' then to_jsonb(new) else null end ->> 'user_id')::uuid,
                   (case when TG_OP <> 'INSERT' then to_jsonb(old) else null end ->> 'user_id')::uuid);
  insert into public.activity_log(actor_id, action, entity, entity_id, details)
  values (auth.uid(), lower(TG_OP), TG_TABLE_NAME, v_id, jsonb_build_object('source', 'chat'));
  return coalesce(new, old);
end;
$$;

DO $$
declare t text;
begin
  foreach t in array array['chat_channels','chat_channel_members','chat_messages'] loop
    if not exists (
      select 1 from pg_trigger tr
      join pg_class c on c.oid = tr.tgrelid
      where tr.tgname = 'chat_activity_audit' and c.relname = t
    ) then
      execute format('create trigger chat_activity_audit after insert or update or delete on public.%I for each row execute function public.audit_chat_activity()', t);
    end if;
  end loop;
end $$;

create or replace function public.audit_profile_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.role <> 'owner' and auth.uid() is not null then
    insert into public.activity_log(actor_id, action, entity, entity_id, details)
    values (auth.uid(), 'delete', 'profiles', old.id, jsonb_build_object('source', 'user_removal'));
  end if;
  return old;
end;
$$;

DO $$
begin
  if not exists (
    select 1 from pg_trigger tr
    join pg_class c on c.oid = tr.tgrelid
    where tr.tgname = 'profile_delete_audit' and c.relname = 'profiles'
  ) then
    create trigger profile_delete_audit before delete on public.profiles
      for each row execute function public.audit_profile_delete();
  end if;
end $$;
