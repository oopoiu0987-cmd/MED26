import { UserError, describeError } from './errors.ts';
export function throwPlatformError(error: unknown): never {
  const record = error && typeof error === 'object' ? error as { code?: unknown; message?: unknown } : null;
  const message = typeof record?.message === 'string' ? record.message : '';
  if (message.includes('add a question or PDF before publishing')) throw new UserError('أضف سؤالاً أو ملف PDF قبل نشر البنك.');
  if (message.includes('order changed; reload the complete list') || message.includes('invalid order scope')) throw new UserError('تغيّرت قائمة العناصر. أعد تحميل القائمة كاملة ثم حاول ترتيبها.');
  if (message.includes('questions are used by an open exam') || message.includes('submit open exams before editing these questions')) throw new UserError('بعض الأسئلة مستخدمة في امتحان مفتوح. يجب إنهاؤه قبل تعديلها أو أرشفتها.');
  if (['PGRST205', 'PGRST204', 'PGRST202', '42P01', '42703', '42883'].includes(String(record?.code))) {
    throw new UserError('لم يكتمل إعداد هذه الميزة في قاعدة البيانات المحددة (تحقق من الترحيلات المطلوبة، بدءًا من 0009، وتحديث مخطط PostgREST)، دون توسيع صلاحيات الوصول.');
  }
  // Preserve a safe explanation through useAsync, which wraps plain PostgREST objects.
  throw new UserError(describeError(error));
}
