import { UserError } from './errors';
import { supabase } from './supabase';

export type FocusRoom = { id: string; name: string; invite_code: string; created_by: string; created_at: string };
export type FocusMember = { room_id: string; user_id: string; role: 'owner' | 'member'; joined_at: string; profile?: { full_name: string | null; email: string | null } | null };
export type FocusTree = 'sprout' | 'pine' | 'oak' | 'cherry' | 'rose' | 'tulip' | 'sunflower' | 'lavender' | 'cactus';
export type FocusSession = { id: string; room_id: string; created_by: string; duration_seconds: number; started_at: string; ends_at: string; status: 'running' | 'completed' | 'withered' | 'cancelled'; tree: FocusTree; created_at: string };
export type FocusSessionMember = { session_id: string; user_id: string; status: 'focusing' | 'completed' | 'gave_up'; joined_at: string; profile?: { full_name: string | null; email: string | null } | null };

function client() { if (!supabase) throw new UserError('سجّل الدخول لاستخدام غرف التركيز.'); return supabase; }

export async function listFocusRooms() {
  const { data, error } = await client().from('focus_rooms').select('id,name,invite_code,created_by,created_at').is('archived_at', null).order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as FocusRoom[];
}
export async function getFocusRoom(roomId: string) {
  const { data, error } = await client().from('focus_rooms').select('id,name,invite_code,created_by,created_at').eq('id', roomId).single();
  if (error) throw error;
  return data as FocusRoom;
}
export async function listFocusMembers(roomId: string) {
  const { data, error } = await client().from('focus_room_members').select('room_id,user_id,role,joined_at,profiles!inner(full_name,email)').eq('room_id', roomId).order('joined_at');
  if (error) throw error;
  return (data ?? []).map((row) => ({ ...row, profile: Array.isArray(row.profiles) ? row.profiles[0] ?? null : row.profiles })) as FocusMember[];
}
export async function listFocusSessions(roomId: string) {
  const { data, error } = await client().from('focus_sessions').select('id,room_id,created_by,duration_seconds,started_at,ends_at,status,tree,created_at').eq('room_id', roomId).order('created_at', { ascending: false }).limit(20);
  if (error) throw error;
  return (data ?? []) as FocusSession[];
}
export async function listSessionMembers(sessionId: string) {
  const { data, error } = await client().from('focus_session_members').select('session_id,user_id,status,joined_at,profiles!inner(full_name,email)').eq('session_id', sessionId).order('joined_at');
  if (error) throw error;
  return (data ?? []).map((row) => ({ ...row, profile: Array.isArray(row.profiles) ? row.profiles[0] ?? null : row.profiles })) as FocusSessionMember[];
}
export async function createFocusRoom(name: string) { const { data, error } = await client().rpc('create_focus_room', { p_name: name }); if (error) throw error; return data as string; }
export async function joinFocusRoom(code: string) { const { data, error } = await client().rpc('join_focus_room', { p_code: code }); if (error) throw error; return data as string; }
export async function startFocusSession(roomId: string, duration: number, tree: string) { const { data, error } = await client().rpc('start_focus_session', { p_room: roomId, p_duration_seconds: duration, p_tree: tree }); if (error) throw error; return data as string; }
export async function giveUpFocusSession(sessionId: string) { const { error } = await client().rpc('give_up_focus_session', { p_session: sessionId }); if (error) throw error; }
export async function completeFocusSession(sessionId: string) { const { error } = await client().rpc('complete_focus_session', { p_session: sessionId }); if (error) throw error; }
export function subscribeToFocusRoom(roomId: string, onChange: () => void) {
  const channel = client().channel(`focus-room-${roomId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'focus_sessions', filter: `room_id=eq.${roomId}` }, onChange).subscribe();
  return () => { void client().removeChannel(channel); };
}
