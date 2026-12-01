import { supabase } from './supabase';
import { UserError } from './errors';

export interface ChatChannel {
  id: string;
  name: string;
  description: string | null;
  created_by: string;
  created_at: string;
}

export interface ChatMember {
  channel_id: string;
  user_id: string;
  role: 'owner' | 'member';
  created_at: string;
  profile?: { full_name: string | null; email: string | null; role: string } | null;
}

export interface ChatAttachment {
  path: string;
  name: string;
  mime: string;
  size: number;
}

export interface ChatMessage {
  id: string;
  channel_id: string;
  user_id: string;
  body: string;
  attachment: ChatAttachment | null;
  created_at: string;
  profile?: { full_name: string | null; email: string | null } | null;
  attachmentUrl?: string | null;
}

function client() {
  if (!supabase) throw new UserError('الخدمة غير مهيأة.');
  return supabase;
}

export async function listChatChannels(): Promise<ChatChannel[]> {
  const { data, error } = await client()
    .from('chat_channels')
    .select('id,name,description,created_by,created_at')
    .is('archived_at', null)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as ChatChannel[];
}

export async function listChatMembers(channelId: string): Promise<ChatMember[]> {
  const { data, error } = await client()
    .from('chat_channel_members')
    .select('channel_id,user_id,role,created_at')
    .eq('channel_id', channelId)
    .order('created_at');
  if (error) throw error;
  const rows = (data ?? []) as Omit<ChatMember, 'profile'>[];
  const ids = [...new Set(rows.map((row) => row.user_id))];
  if (ids.length === 0) return [];
  const { data: profiles } = await client()
    .from('profiles')
    .select('id,full_name,email,role')
    .in('id', ids);
  const byId = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
  return rows.map((row) => ({ ...row, profile: byId.get(row.user_id) ?? null }));
}

export async function listChatMessages(channelId: string): Promise<ChatMessage[]> {
  const { data, error } = await client()
    .from('chat_messages')
    .select('id,channel_id,user_id,body,attachment,created_at')
    .eq('channel_id', channelId)
    .order('created_at', { ascending: true })
    .limit(500);
  if (error) throw error;
  const rows = (data ?? []) as ChatMessage[];
  const ids = [...new Set(rows.map((row) => row.user_id))];
  if (ids.length > 0) {
    const { data: profiles } = await client().from('profiles').select('id,full_name,email').in('id', ids);
    const byId = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
    rows.forEach((row) => { row.profile = byId.get(row.user_id) ?? null; });
  }
  return addAttachmentUrls(rows);
}

async function addAttachmentUrls(messages: ChatMessage[]): Promise<ChatMessage[]> {
  return Promise.all(messages.map(async (message) => {
    if (!message.attachment?.path) return message;
    const { data } = await client().storage.from('chat-files').createSignedUrl(message.attachment.path, 3600);
    return { ...message, attachmentUrl: data?.signedUrl ?? null };
  }));
}

export async function createChatChannel(name: string, description: string): Promise<string> {
  const { data, error } = await client().rpc('create_chat_channel', {
    p_name: name,
    p_description: description || null,
  });
  if (error) throw error;
  return data as string;
}

export async function addChatMember(channelId: string, userId: string): Promise<void> {
  const { error } = await client().rpc('add_chat_member', { p_channel: channelId, p_user: userId });
  if (error) throw error;
}

export async function removeChatMember(channelId: string, userId: string): Promise<void> {
  const { error } = await client().rpc('remove_chat_member', { p_channel: channelId, p_user: userId });
  if (error) throw error;
}

export async function sendChatMessage(
  channelId: string,
  userId: string,
  body: string,
  file?: File,
): Promise<void> {
  const text = body.trim();
  if (!text && !file) throw new UserError('اكتب رسالة أو اختر ملفاً.');
  let attachment: ChatAttachment | null = null;
  if (file) {
    if (file.size > 25 * 1024 * 1024) throw new UserError('الملف أكبر من 25 ميجابايت.');
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100) || 'file';
    const user = (await client().auth.getUser()).data.user;
    if (!user) throw new UserError('سجّل الدخول للمتابعة.');
    const path = `${channelId}/${user.id}/${crypto.randomUUID()}-${safeName}`;
    const { error } = await client().storage.from('chat-files').upload(path, file, {
      contentType: file.type || 'application/octet-stream',
      upsert: false,
    });
    if (error) throw error;
    attachment = { path, name: file.name, mime: file.type || 'application/octet-stream', size: file.size };
  }
  const { error } = await client().from('chat_messages').insert({
    channel_id: channelId,
    user_id: userId,
    body: text,
    attachment,
  });
  if (error) throw error;
}

export async function deleteChatMessage(messageId: string, attachmentPath?: string | null): Promise<void> {
  const { error } = await client().rpc('delete_chat_message', { p_message: messageId });
  if (error) throw error;
  if (attachmentPath) {
    await client().storage.from('chat-files').remove([attachmentPath]);
  }
}

export function subscribeToChatMessages(channelId: string, onMessage: (message: ChatMessage) => void) {
  const channel = client()
    .channel(`admin-chat-${channelId}`)
    .on('postgres_changes', {
      event: 'INSERT', schema: 'public', table: 'chat_messages', filter: `channel_id=eq.${channelId}`,
    }, async (payload) => {
      const row = payload.new as ChatMessage;
      const { data } = await client().from('profiles').select('full_name,email').eq('id', row.user_id).maybeSingle();
      const [withUrl] = await addAttachmentUrls([{ ...row, profile: data }]);
      onMessage(withUrl);
    })
    .subscribe();
  return () => { void client().removeChannel(channel); };
}
