/** Error whose message is already written for the user. */
export class UserError extends Error {}

const CODE_MESSAGES: Record<string, string> = {
  '42501': 'ليست لديك صلاحية لتنفيذ هذا الإجراء.',
  '23505': 'يوجد عنصر آخر بنفس القيمة الفريدة.',
  '23503': 'لا يمكن تنفيذ العملية لارتباطها بعناصر أخرى.',
  '23514': 'البيانات غير صالحة. تحقق من المدخلات.',
  '22P02': 'معرّف غير صالح.',
  P0001: 'بيانات الأسئلة غير صالحة. راجع الملف وحاول مرة أخرى.',
  P0002: 'العنصر المطلوب غير موجود.',
};

/** Turns Supabase, Postgres and app errors into a short Arabic message. */
export function describeError(error: unknown): string {
  if (error instanceof UserError) return error.message;
  if (error && typeof error === 'object') {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && CODE_MESSAGES[code]) return CODE_MESSAGES[code];
  }
  return 'تعذّر تنفيذ العملية. حاول مرة أخرى.';
}
