import { answerFeedback, listPublicQuestionsByIds } from './quiz';
import { UserError } from './errors';

export type AiExplainMode = 'explain_correct' | 'why_choices' | 'hint' | 'simplify';
export interface AiExplainResponse { answer: string }

/**
 * Reliable, zero-quota explanation based on the verified answer and explanation
 * stored for the question. It deliberately does not call an external AI model.
 */
export async function explainQuestion(input: {
  questionId: string; mode?: AiExplainMode; followup?: string;
}): Promise<AiExplainResponse> {
  const [question] = await listPublicQuestionsByIds([input.questionId]);
  if (!question) throw new UserError('تعذّر تحميل السؤال.');
  const feedback = await answerFeedback(input.questionId);
  const correctChoice = question.choices[feedback.correctIndex] ?? `الخيار ${feedback.correctIndex + 1}`;
  const original = feedback.explanation.trim();
  const lines = [
    `الإجابة الصحيحة: ${correctChoice}`,
    original ? `الشرح المسجل: ${original}` : 'لا يوجد شرح مسجل لهذا السؤال بعد.',
  ];
  if (input.mode === 'why_choices') {
    lines.push('', 'مراجعة الخيارات:');
    question.choices.forEach((choice, index) => {
      lines.push(`${choice} — ${index === feedback.correctIndex ? 'هذا هو الخيار الصحيح المسجل.' : 'ليس الخيار الصحيح المسجل لهذا السؤال.'}`);
    });
  }
  if (input.followup?.trim()) lines.push('', `بالنسبة لسؤالك الإضافي: ${input.followup.trim()}`, 'الإجابة مبنية على الشرح المسجل في بنك الأسئلة لتجنب اختلاق معلومة غير موثقة.');
  return { answer: lines.join('\n') };
}
