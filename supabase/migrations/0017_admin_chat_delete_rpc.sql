-- MED26 0017 · Delete admin chat messages through a staff-only RPC
create or replace function public.delete_chat_message(p_message uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  delete from public.chat_messages where id = p_message;
  if not found then
    raise exception 'message not found' using errcode = 'P0002';
  end if;
end $$;

grant execute on function public.delete_chat_message(uuid) to authenticated;
