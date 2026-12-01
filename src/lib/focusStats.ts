import { UserError } from './errors';
import { supabase } from './supabase';

export type FocusAnalytics = {
  period: 'week' | 'month';
  total_focus_seconds: number;
  successful_sessions: number;
  withered_sessions: number;
  success_rate: number;
  points: number;
  level: number;
  tree_branch: 'seed' | 'sapling' | 'grove' | 'forest' | 'ancient';
  daily: Array<{ day: string; minutes: number }>;
};
export type FocusAchievement = { code: string; title: string; description: string; icon: string; threshold_points: number };

function client() { if (!supabase) throw new UserError('سجّل الدخول لعرض إحصاءات التركيز.'); return supabase; }

export async function getFocusAnalytics(period: 'week' | 'month') {
  const { data, error } = await client().rpc('get_focus_analytics', { p_period: period });
  if (error) throw error;
  return data as FocusAnalytics;
}
export async function getFocusAchievements() {
  const { data, error } = await client().from('focus_achievements').select('code,title,description,icon,threshold_points').order('threshold_points');
  if (error) throw error;
  return (data ?? []) as FocusAchievement[];
}
export async function getEarnedFocusAchievements() {
  const { data, error } = await client().from('focus_user_achievements').select('achievement_code,earned_at');
  if (error) throw error;
  return (data ?? []) as Array<{ achievement_code: string; earned_at: string }>;
}
