-- MED26 0035: restore the two chat RPCs required by the admin client.
-- Additive only: no tables, rows, or existing chat permissions are removed.

create or replace function public.list_chat_staff()
returns table(id uuid, email text, full_name text, role public.user_role)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  return query
    select p.id, p.email, p.full_name, p.role
    from public.profiles p
    where p.role in ('owner', 'admin')
    order by p.created_at, p.id;
end $$;

grant execute on function public.list_chat_staff() to authenticated;

create or replace function public.list_chat_messages(
  p_channel uuid,
  p_limit integer default 100,
  p_before_created_at timestamptz default null,
  p_before_id uuid default null
)
returns table(
  id uuid,
  channel_id uuid,
  user_id uuid,
  body text,
  attachment jsonb,
  created_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_chat_member(p_channel) then
    raise exception 'staff only or channel unavailable' using errcode = '42501';
  end if;
  if (p_before_created_at is null) <> (p_before_id is null) then
    raise exception 'invalid cursor' using errcode = '22023';
  end if;
  return query
    select m.id, m.channel_id, m.user_id, m.body, m.attachment, m.created_at
    from public.chat_messages m
    where m.channel_id = p_channel
      and (
        p_before_created_at is null
        or (m.created_at, m.id) < (p_before_created_at, p_before_id)
      )
    order by m.created_at desc, m.id desc
    limit least(greatest(coalesce(p_limit, 100), 1), 500);
end $$;

grant execute on function public.list_chat_messages(uuid, integer, timestamptz, uuid) to authenticated;

notify pgrst, 'reload schema';
