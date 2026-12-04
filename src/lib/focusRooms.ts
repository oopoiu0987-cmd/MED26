import { UserError } from './errors';
import { supabase } from './supabase';

export type FocusRoom = { id: string; name: string; invite_code: string; created_by: string; created_at: string; running_session?: { id: string; ends_at: string } | null };
export type FocusMember = { room_id: string; user_id: string; role: 'owner' | 'member'; joined_at: string; profile?: { full_name: string | null; email: null } | null };
export type FocusTree = 'sprout' | 'pine' | 'oak' | 'cherry' | 'rose' | 'tulip' | 'sunflower' | 'lavender' | 'cactus';
export type FocusSession = { id: string; room_id: string; created_by: string; duration_seconds: number; started_at: string; ends_at: string; status: 'running' | 'completed' | 'withered' | 'cancelled'; tree: FocusTree; created_at: string };
export type FocusSessionMember = { session_id: string; user_id: string; status: 'focusing' | 'completed' | 'gave_up'; joined_at: string; profile?: { full_name: string | null; email: null } | null };

function client() { if (!supabase) throw new UserError('سجّل الدخول لاستخدام غرف التركيز.'); return supabase; }

function throwFocusError(error: { code?: string; message?: string } | null) {
  if (!error) return;
  const messages: Record<string, string> = {
    'login required': 'سجّل الدخول لاستخدام غرف التركيز.',
    'room member only': 'هذه الغرفة متاحة لأعضائها فقط. انضم إليها بكود الدعوة.',
    'session participant only': 'أنت لست مشاركًا في هذه الجلسة.',
    'room not found': 'الغرفة غير موجودة أو مؤرشفة. تحقق من كود الدعوة.',
    'invalid room name': 'اكتب اسم غرفة من 1 إلى 80 حرفًا.',
    'invalid invite code': 'كود الدعوة يتكوّن من 6 أحرف أو أرقام.',
    'invalid focus duration': 'اختر مدة من 1 إلى 300 دقيقة.',
    'session is still running': 'الوقت لم ينتهِ على الخادم بعد. ستتم إعادة المحاولة تلقائيًا.',
  };
  const message = Object.entries(messages).find(([key]) => error.message?.includes(key))?.[1];
  if (message) throw new UserError(message);
  if (error.code === 'PGRST202' || error.code === '42P01' || error.code === '42883') {
    throw new UserError('تحتاج خدمة غرف التركيز إلى تحديث قاعدة البيانات. تواصل مع مسؤول MED26.');
  }
  throw error;
}

export async function listFocusRooms() {
  // A left embed keeps rooms with no session and makes an existing running tree discoverable.
  const { data, error } = await client().from('focus_rooms').select('id,name,invite_code,created_by,created_at,focus_sessions(id,ends_at)').eq('focus_sessions.status', 'running').is('archived_at', null).order('created_at', { ascending: false });
  throwFocusError(error);
  return (data ?? []).map(({ focus_sessions, ...room }) => ({ ...room, running_session: focus_sessions?.[0] ?? null })) as FocusRoom[];
}
export async function getFocusRoom(roomId: string) {
  const { data, error } = await client().from('focus_rooms').select('id,name,invite_code,created_by,created_at').eq('id', roomId).is('archived_at', null).single();
  throwFocusError(error);
  return data as FocusRoom;
}
export async function listFocusMembers(roomId: string) {
  // Profiles RLS stays private. The RPC authorizes room membership and returns names, never emails.
  const { data, error } = await client().rpc('get_focus_room_members', { p_room: roomId });
  throwFocusError(error);
  return (data ?? []) as FocusMember[];
}
export async function listFocusSessions(roomId: string) {
  const { data, error } = await client().from('focus_sessions').select('id,room_id,created_by,duration_seconds,started_at,ends_at,status,tree,created_at').eq('room_id', roomId).order('created_at', { ascending: false }).limit(20);
  throwFocusError(error);
  return (data ?? []) as FocusSession[];
}
export async function listSessionMembers(sessionId: string) {
  const { data, error } = await client().rpc('get_focus_session_members', { p_session: sessionId });
  throwFocusError(error);
  return (data ?? []) as FocusSessionMember[];
}
export async function createFocusRoom(name: string) {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 80) throw new UserError('اكتب اسم غرفة من 1 إلى 80 حرفًا.');
  const { data, error } = await client().rpc('create_focus_room', { p_name: trimmed });
  throwFocusError(error);
  return data as string;
}
export async function joinFocusRoom(code: string) {
  const normalized = code.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(normalized)) throw new UserError('كود الدعوة يتكوّن من 6 أحرف أو أرقام.');
  const { data, error } = await client().rpc('join_focus_room', { p_code: normalized });
  throwFocusError(error);
  return data as string;
}
export async function startFocusSession(roomId: string, duration: number, tree: FocusTree) {
  if (!Number.isInteger(duration) || duration < 60 || duration > 18000) throw new UserError('اختر مدة من 1 إلى 300 دقيقة.');
  const { data, error } = await client().rpc('start_focus_session', { p_room: roomId, p_duration_seconds: duration, p_tree: tree });
  throwFocusError(error);
  return data as string;
}
export async function giveUpFocusSession(sessionId: string) { const { error } = await client().rpc('give_up_focus_session', { p_session: sessionId }); throwFocusError(error); }
export async function completeFocusSession(sessionId: string) { const { error } = await client().rpc('complete_focus_session', { p_session: sessionId }); throwFocusError(error); }
export function subscribeToFocusRoom(roomId: string, onChange: () => void) {
  const api = client();
  const channel = api.channel(`focus-room-${roomId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'focus_sessions', filter: `room_id=eq.${roomId}` }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'focus_room_members', filter: `room_id=eq.${roomId}` }, onChange)
    .subscribe();
  return () => { void api.removeChannel(channel); };
}
