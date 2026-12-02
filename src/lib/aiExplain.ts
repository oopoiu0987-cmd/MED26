import { supabase } from './supabase';
import { UserError } from './errors';

export type AiExplainMode = 'explain_correct' | 'why_choices' | 'hint' | 'simplify';

export interface AiExplainResponse {
  answer: string;
}

export async function explainQuestion(input: {
  questionId: string;
  mode: AiExplainMode;
  followup?: string;
}): Promise<AiExplainResponse> {
  if (!supabase) throw new UserError('الخدمة غير مهيأة.');
  const { data, error } = await supabase.functions.invoke('ai-explain', {
    body: {
      questionId: input.questionId,
      mode: input.mode,
      followup: input.followup?.trim().slice(0, 1200) || '',
    },
  });
  if (error) {
    let message = 'تعذّر الاتصال بخدمة الشرح. حاول مرة أخرى.';
    try {
      const body = await error.context?.json();
      if (body?.error === 'unauthorized') message = 'سجّل الدخول لاستخدام الشرح بالذكاء الاصطناعي.';
      if (body?.error === 'rate_limit') message = 'أرسلت طلبات كثيرة. انتظر قليلاً ثم حاول مرة أخرى.';
      if (body?.error === 'provider_unavailable') message = 'خدمة الذكاء الاصطناعي مشغولة مؤقتاً. حاول لاحقاً.';
    } catch {
      /* Keep a safe user-facing message. */
    }
    throw new Error(message);
  }
  if (!data?.answer || typeof data.answer !== 'string') throw new Error('لم يصل شرح صالح من الخدمة.');
  return { answer: data.answer };
}
