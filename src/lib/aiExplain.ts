import { supabase } from './supabase';
import { UserError } from './errors';

export type AiExplainMode = 'explain_correct' | 'why_choices' | 'hint' | 'simplify';
export interface AiExplainResponse { answer: string }

function recordedReason(choice: string, explanation: string) {
  const tokens = choice.toLocaleLowerCase().split(/[^a-z0-9]+/).filter((token) => token.length >= 5);
  const sentence = explanation.split(/[.!?;]\s+/).find((part) => {
    const lower = part.toLocaleLowerCase();
    return tokens.some((token) => lower.includes(token));
  });
  return sentence?.trim() || 'الشرح المسجل لا يحتوي سببًا منفصلًا لهذا الخيار؛ لا نضيف سببًا طبيًا غير موثق.';
}

/**
 * Reliable, zero-quota explanation based on the verified answer and explanation
 * stored for the question. It deliberately does not call an external AI model.
 */
export async function explainQuestion(input: {
  questionId: string; mode?: AiExplainMode; followup?: string;
}): Promise<AiExplainResponse> {
  if (!supabase) throw new UserError('الخدمة غير مهيأة.');
  const { data, error } = await supabase.rpc('get_ai_question_context', { p_question: input.questionId });
  if (error) {
    if (error.message === 'answer blocked: exam open') {
      throw new UserError('لا يمكن عرض الإجابة أثناء امتحان مفتوح. أنهِ الامتحان أولاً.');
    }
    throw new UserError('تعذّر تحميل شرح السؤال. حاول مرة أخرى.');
  }
  const context = Array.isArray(data) ? data[0] : data;
  if (!context || typeof context !== 'object') throw new UserError('لا يتوفر شرح لهذا السؤال.');
  const question = context as { choices?: unknown; correct_index?: unknown; explanation?: unknown };
  if (!Array.isArray(question.choices) || typeof question.correct_index !== 'number' ||
    !Number.isInteger(question.correct_index) || question.correct_index < 0 || question.correct_index >= question.choices.length) {
    throw new UserError('بيانات شرح السؤال غير صالحة.');
  }
  const choices = question.choices.filter((choice): choice is string => typeof choice === 'string');
  const correctIndex = question.correct_index;
  const correctChoice = choices[correctIndex] ?? `الخيار ${correctIndex + 1}`;
  const original = typeof question.explanation === 'string' ? question.explanation.trim() : '';
  const lines = [
    `الإجابة الصحيحة: ${correctChoice}`,
    original ? `الشرح المسجل: ${original}` : 'لا يوجد شرح مسجل لهذا السؤال بعد.',
  ];
  if (input.mode === 'why_choices') {
    lines.push('', 'مراجعة الخيارات:');
    choices.forEach((choice, index) => {
      lines.push(index === correctIndex
        ? `${choice} — الإجابة الصحيحة، لأنها تتوافق مع الشرح المسجل.`
        : `${choice} — سبب الاستبعاد بحسب الشرح المسجل: ${recordedReason(choice, original)}`);
    });
  }
  if (input.followup?.trim()) lines.push('', `بالنسبة لسؤالك الإضافي: ${input.followup.trim()}`, 'الإجابة مبنية على الشرح المسجل في بنك الأسئلة لتجنب اختلاق معلومة غير موثقة.');
  return { answer: lines.join('\n') };
}
