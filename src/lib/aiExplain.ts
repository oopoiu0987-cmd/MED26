import { supabase } from './supabase';
import { UserError } from './errors';
import { AiExplainError, edgeFailure } from './aiRequestErrors';

export type AiExplainMode = 'explain_correct' | 'why_choices' | 'hint' | 'simplify';
export interface AiExplainResponse { answer: string }
export async function explainQuestion(input: {
  questionId: string; mode: AiExplainMode; followup?: string;
}): Promise<AiExplainResponse> {
  if (!supabase) throw new UserError('الخدمة غير مهيأة.');
  const { data: auth, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !auth.session || auth.session.user.is_anonymous) throw new AiExplainError('unauthorized');
  const { data, error } = await supabase.functions.invoke('ai-explain', {
    headers: { Authorization: `Bearer ${auth.session.access_token}` },
    body: { questionId: input.questionId, mode: input.mode, followup: input.followup?.trim().slice(0, 1200) || '' },
  });
  if (error) throw new AiExplainError((await edgeFailure(error)).code);
  if (data?.error) throw new AiExplainError(typeof data.error === 'string' ? data.error : 'internal_error');
  if (typeof data?.answer !== 'string' || !data.answer.trim()) throw new AiExplainError('provider_invalid_response');
  return { answer: data.answer.trim() };
}
