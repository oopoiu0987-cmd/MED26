-- MED26 · 0012 · Admin chat channels, messages, members and private attachments
-- Run once in Supabase SQL Editor after migration 0011.

create table if not exists public.chat_channels (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  description text,
  created_by uuid not null references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  archived_at timestamptz
);

create table if not exists public.chat_channel_members (
  channel_id uuid not null references public.chat_channels(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  added_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  role text not null default 'member' check (role in ('owner', 'member')),
  primary key (channel_id, user_id)
);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.chat_channels(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  body text not null default '',
  attachment jsonb,
  created_at timestamptz not null default now(),
  constraint chat_messages_body_or_attachment check (
    char_length(trim(body)) > 0 or attachment is not null
  )
);

create index if not exists chat_channels_created_at_idx on public.chat_channels(created_at desc);
create index if not exists chat_channel_members_user_idx on public.chat_channel_members(user_id);
create index if not exists chat_messages_channel_created_idx on public.chat_messages(channel_id, created_at);

create or replace function public.is_chat_member(p_channel uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.chat_channel_members m
    where m.channel_id = p_channel and m.user_id = coalesce(p_user, auth.uid())
  ) and public.is_staff();
$$;

create or replace function public.is_chat_owner(p_channel uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.chat_channel_members m
    where m.channel_id = p_channel and m.user_id = coalesce(p_user, auth.uid()) and m.role = 'owner'
  ) and public.is_staff();
$$;

create or replace function public.create_chat_channel(p_name text, p_description text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  insert into public.chat_channels(name, description, created_by)
  values (trim(p_name), nullif(trim(coalesce(p_description, '')), ''), auth.uid())
  returning id into v_id;
  insert into public.chat_channel_members(channel_id, user_id, added_by, role)
  values (v_id, auth.uid(), auth.uid(), 'owner');
  return v_id;
end $$;

create or replace function public.add_chat_member(p_channel uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_chat_owner(p_channel) and not public.is_owner() then
    raise exception 'channel owner only' using errcode = '42501';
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
  if not public.is_chat_owner(p_channel) and not public.is_owner() then
    raise exception 'channel owner only' using errcode = '42501';
  end if;
  delete from public.chat_channel_members
   where channel_id = p_channel and user_id = p_user and role <> 'owner';
end $$;

revoke all on public.chat_channels, public.chat_channel_members, public.chat_messages from anon, authenticated;
grant select on public.chat_channels, public.chat_channel_members, public.chat_messages to authenticated;
grant insert on public.chat_messages to authenticated;
grant execute on function public.is_chat_member(uuid, uuid), public.is_chat_owner(uuid, uuid), public.create_chat_channel(text, text), public.add_chat_member(uuid, uuid), public.remove_chat_member(uuid, uuid) to authenticated;

alter table public.chat_channels enable row level security;
alter table public.chat_channel_members enable row level security;
alter table public.chat_messages enable row level security;

create policy chat_channels_select on public.chat_channels for select to authenticated
  using (public.is_chat_member(id));
create policy chat_members_select on public.chat_channel_members for select to authenticated
  using (public.is_chat_member(channel_id));
create policy chat_messages_select on public.chat_messages for select to authenticated
  using (public.is_chat_member(channel_id));
create policy chat_messages_insert on public.chat_messages for insert to authenticated
  with check (public.is_chat_member(channel_id) and user_id = auth.uid());
create policy chat_messages_update on public.chat_messages for update to authenticated
  using (user_id = auth.uid() or public.is_chat_owner(channel_id))
  with check (user_id = auth.uid() or public.is_chat_owner(channel_id));
create policy chat_messages_delete on public.chat_messages for delete to authenticated
  using (user_id = auth.uid() or public.is_chat_owner(channel_id));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-files', 'chat-files', false, 26214400,
  array['image/jpeg','image/png','image/gif','image/webp','application/pdf','text/plain','application/zip','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']
)
on conflict (id) do update set public = false, file_size_limit = 26214400;

create policy chat_files_read on storage.objects for select to authenticated
  using (
    bucket_id = 'chat-files'
    and public.is_chat_member((storage.foldername(name))[1]::uuid)
  );
create policy chat_files_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'chat-files'
    and public.is_chat_member((storage.foldername(name))[1]::uuid)
    and (storage.foldername(name))[2] = auth.uid()::text
  );
create policy chat_files_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'chat-files'
    and ((storage.foldername(name))[2] = auth.uid()::text or public.is_chat_owner((storage.foldername(name))[1]::uuid))
  );

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_messages'
  ) then
    alter publication supabase_realtime add table public.chat_messages;
  end if;
exception when undefined_object then
  null;
end $$;
