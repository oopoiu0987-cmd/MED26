-- MED26 0015 · Allow every staff member of an admin channel to delete messages
 drop policy if exists chat_messages_delete on public.chat_messages;
 create policy chat_messages_delete on public.chat_messages for delete to authenticated
   using (public.is_chat_member(channel_id));
