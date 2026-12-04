import { supabase } from './supabase';
import { UserError, describeError } from './errors';
import type { AdminProfile } from './admin';
import { collectPages } from './adminRules';

export interface ChatChannel { id: string; name: string; description: string | null; created_by: string | null; created_at: string }
export interface ChatMember {
  channel_id: string; user_id: string; role: 'owner' | 'member'; created_at: string;
  profile?: { full_name: string | null; email: string | null; role: string } | null;
}
export interface ChatAttachment { path: string; name: string; mime: string; size: number }
export interface ChatMessage {
  id: string; channel_id: string; user_id: string | null; body: string;
  attachment: ChatAttachment | null; created_at: string;
  profile?: { full_name: string | null; email: string | null } | null;
  attachmentUrl?: string | null;
}
export const CHAT_PAGE_SIZE = 100;
const MESSAGE_COLUMNS = 'id,channel_id,user_id,body,attachment,created_at';
const MIME_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf', 'text/plain', 'application/zip',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);
function client() { if (!supabase) throw new UserError('الخدمة غير مهيأة.'); return supabase; }

export async function listChatStaffProfiles(): Promise<AdminProfile[]> {
  const { data, error } = await client().rpc('list_chat_staff');
  if (error) throw error;
  return ((data ?? []) as { id: string; email: string | null; full_name: string | null; role: AdminProfile['role'] }[])
    .map((p) => ({ id: p.id, email: p.email, fullName: p.full_name, role: p.role }));
}
export async function listChatChannels(): Promise<ChatChannel[]> {
  return await collectPages((from, to) => client().from('chat_channels')
    .select('id,name,description,created_by,created_at').is('archived_at', null)
    .order('created_at', { ascending: false }).order('id').range(from, to)) as ChatChannel[];
}
export async function listChatMembers(channelId: string): Promise<ChatMember[]> {
  const [rows, profiles] = await Promise.all([
    collectPages((from, to) => client().from('chat_channel_members')
      .select('channel_id,user_id,role,created_at').eq('channel_id', channelId)
      .order('created_at').order('user_id').range(from, to)),
    listChatStaffProfiles(),
  ]);
  const byId = new Map(profiles.map((p) => [p.id, { full_name: p.fullName, email: p.email, role: p.role }]));
  return (rows as Omit<ChatMember, 'profile'>[]).map((row) => ({ ...row, profile: byId.get(row.user_id) ?? null }));
}
export async function listChatMessages(channelId: string, before?: Pick<ChatMessage, 'id' | 'created_at'>): Promise<ChatMessage[]> {
  const { data, error } = await client().rpc('list_chat_messages', {
    p_channel: channelId, p_limit: CHAT_PAGE_SIZE,
    p_before_created_at: before?.created_at ?? null, p_before_id: before?.id ?? null,
  });
  if (error) throw error;
  const profiles = await listChatStaffProfiles();
  const byId = new Map(profiles.map((p) => [p.id, { full_name: p.fullName, email: p.email }]));
  const rows = ((data ?? []) as ChatMessage[]).reverse().map((row) => ({ ...row, profile: row.user_id ? byId.get(row.user_id) ?? null : null }));
  return addAttachmentUrls(rows);
}
async function addAttachmentUrls(messages: ChatMessage[]): Promise<ChatMessage[]> {
  const paths = [...new Set(messages.flatMap((m) => m.attachment?.path ? [m.attachment.path] : []))];
  if (!paths.length) return messages;
  // One storage request for the page, not one request for each attachment.
  try {
    const { data } = await client().storage.from('chat-files').createSignedUrls(paths, 3600);
    const urls = new Map((data ?? []).map((entry) => [entry.path, entry.signedUrl]));
    return messages.map((m) => ({ ...m, attachmentUrl: m.attachment ? urls.get(m.attachment.path) ?? null : null }));
  } catch { return messages.map((m) => ({ ...m, attachmentUrl: null })); }
}
export async function createChatChannel(name: string, description: string): Promise<string> {
  const { data, error } = await client().rpc('create_chat_channel', { p_name: name, p_description: description || null });
  if (error) throw error; return data as string;
}
export async function addChatMember(channelId: string, userId: string): Promise<void> {
  const { error } = await client().rpc('add_chat_member', { p_channel: channelId, p_user: userId }); if (error) throw error;
}
export async function removeChatMember(channelId: string, userId: string): Promise<void> {
  const { error } = await client().rpc('remove_chat_member', { p_channel: channelId, p_user: userId }); if (error) throw error;
}
export async function sendChatMessage(channelId: string, userId: string, body: string, file?: File): Promise<ChatMessage> {
  const text = body.trim();
  if (!text && !file) throw new UserError('اكتب رسالة أو اختر ملفاً.');
  if (text.length > 10000) throw new UserError('الرسالة تتجاوز ١٠٠٠٠ حرف.');
  const { data: authData, error: authError } = await client().auth.getUser();
  if (authError) throw authError;
  if (!authData.user || authData.user.id !== userId) throw new UserError('سجّل الدخول للمتابعة.');
  let attachment: ChatAttachment | null = null;
  if (file) {
    if (file.size < 1 || file.size > 25 * 1024 * 1024) throw new UserError('اختر ملفاً غير فارغ حتى 25 ميجابايت.');
    if (!MIME_TYPES.has(file.type)) throw new UserError('نوع الملف غير مدعوم. استخدم صورة أو PDF أو مستند Office أو ZIP أو نصاً.');
    if (file.name.length > 255) throw new UserError('اسم الملف يتجاوز ٢٥٥ حرفاً.');
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100) || 'file';
    const path = `${channelId}/${authData.user.id}/${crypto.randomUUID()}-${safeName}`;
    const { error } = await client().storage.from('chat-files').upload(path, file, { contentType: file.type, upsert: false });
    if (error) throw error;
    attachment = { path, name: file.name, mime: file.type, size: file.size };
  }
  const { data, error } = await client().from('chat_messages')
    .insert({ channel_id: channelId, user_id: authData.user.id, body: text, attachment }).select(MESSAGE_COLUMNS).single();
  if (error || !data) {
    if (attachment) {
      const cleanup = await client().storage.from('chat-files').remove([attachment.path]);
      if (cleanup.error) throw new UserError(`${describeError(error)} تعذّر تنظيف الملف المرفوع؛ راجع التخزين قبل إعادة الرفع.`);
    }
    throw error ?? new UserError('تعذّر حفظ الرسالة.');
  }
  const [message] = await addAttachmentUrls([{ ...data, profile: { full_name: authData.user.user_metadata?.full_name ?? null, email: authData.user.email ?? null } } as ChatMessage]);
  return message;
}
/** Returns false when the message was removed but storage cleanup failed. */
export async function deleteChatMessage(messageId: string): Promise<boolean> {
  const { data, error } = await client().rpc('delete_chat_message', { p_message: messageId });
  if (error) throw error;
  const attachment = data as ChatAttachment | null;
  if (!attachment?.path) return true;
  const cleanup = await client().storage.from('chat-files').remove([attachment.path]);
  return !cleanup.error;
}
export function subscribeToChatMessages(channelId: string, onMessage: (message: ChatMessage) => void, onDelete?: (id: string) => void) {
  let alive = true;
  const channel = client().channel(`admin-chat-${channelId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: `channel_id=eq.${channelId}` }, async (payload) => {
      const row = payload.new as ChatMessage;
      try {
        const profiles = await listChatStaffProfiles();
        const profile = profiles.find((p) => p.id === row.user_id);
        const [message] = await addAttachmentUrls([{ ...row, profile: profile ? { full_name: profile.fullName, email: profile.email } : null }]);
        if (alive) onMessage(message);
      } catch { if (alive) onMessage(row); }
    })
    // Supabase DELETE events cannot be filtered. The caller only removes an ID
    // already present in this channel; all channels are intentionally staff-only.
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'chat_messages' }, (payload) => {
      if (alive && typeof payload.old.id === 'string') onDelete?.(payload.old.id);
    }).subscribe();
  return () => { alive = false; void client().removeChannel(channel); };
}
