-- MED26 0016 · Admin staff access to admin chat channels
create or replace function public.is_chat_member(p_channel uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_staff();
$$;

create or replace function public.add_chat_member(p_channel uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  if not exists (select 1 from public.chat_channels where id = p_channel and archived_at is null) then
    raise exception 'channel not found' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = p_user and role in ('owner','admin')) then
    raise exception 'chat members must be staff' using errcode = '42501';
  end if;
  insert into public.chat_channel_members(channel_id, user_id, added_by, role)
  values (p_channel, p_user, auth.uid(), 'member')
  on conflict (channel_id, user_id) do nothing;
end $$;

create or replace function public.remove_chat_member(p_channel uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  delete from public.chat_channel_members
   where channel_id = p_channel and user_id = p_user and role <> 'owner';
end $$;
