/** Error whose message is already written for the user. */
export class UserError extends Error {}

/**
 * Database messages are matched first, because one error code covers several situations.
 * Keys are the exact messages raised by the SQL functions.
 */
const MESSAGE_RULES: [string, string][] = [
  ['answer blocked: exam open', 'لديك امتحان مفتوح يتضمن هذا السؤال. أنهِ الامتحان أو ابدأ من جديد لعرض الإجابة.'],
  ['open exam content unavailable', 'بعض أسئلة الامتحان المفتوح لم تعد متاحة. ابدأ امتحاناً جديداً.'],
  ['submit the open exam first', 'أنهِ الامتحان المفتوح أولاً، ثم أعد المحاولة.'],
  ['time is up', 'انتهى وقت الامتحان، ولن تُقبل إجابات جديدة.'],
  ['attempt is closed', 'تم تسليم هذا الامتحان أو إنهاؤه بالفعل.'],
  ['question not in this exam', 'هذا السؤال ليس ضمن الامتحان الحالي.'],
  ['question unavailable', 'هذا السؤال لم يعد متاحاً.'],
  ['question not found', 'هذا السؤال غير متاح حالياً.'],
  ['bank not found', 'هذا البنك غير متاح حالياً.'],
  ['bank has no questions', 'لا توجد أسئلة في هذا البنك بعد.'],
  ['invalid choice', 'الاختيار غير صالح.'],
  ['sign in required', 'سجّل الدخول للمتابعة.'],
  ['room already has a running session', 'توجد جلسة تركيز نشطة في هذه الغرفة، وتم فتحها لك بدل إنشاء جلسة مكررة.'],
];

const CODE_MESSAGES: Record<string, string> = {
  '42501': 'ليست لديك صلاحية لتنفيذ هذا الإجراء.',
  '23505': 'يوجد عنصر آخر بنفس القيمة الفريدة.',
  '23503': 'لا يمكن تنفيذ العملية لارتباطها بعناصر أخرى.',
  '23514': 'البيانات غير صالحة. تحقق من المدخلات.',
  '22P02': 'معرّف غير صالح.',
  P0001: 'البيانات غير صالحة. راجع المدخلات وحاول مرة أخرى.',
  P0002: 'العنصر المطلوب غير موجود.',
};

/** Turns Supabase, Postgres and app errors into a short Arabic message. */
export function describeError(error: unknown): string {
  if (error instanceof UserError) return error.message;
  if (error && typeof error === 'object') {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string') {
      const rule = MESSAGE_RULES.find(([text]) => message.includes(text));
      if (rule) return rule[1];
    }
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && CODE_MESSAGES[code]) return CODE_MESSAGES[code];
  }
  return 'تعذّر تنفيذ العملية. حاول مرة أخرى.';
}
