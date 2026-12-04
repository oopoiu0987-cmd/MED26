import { UserError } from './errors.ts';

export async function edgeFailure(error: unknown) {
  const context = error && typeof error === 'object' ? (error as { context?: unknown }).context : null;
  let code = 'network_error'; let retryAfter = 0;
  if (context instanceof Response) {
    try {
      const body: unknown = await context.clone().json();
      if (body && typeof body === 'object') {
        const data = body as { error?: unknown; retryAfter?: unknown };
        if (typeof data.error === 'string' && /^[a-z_]{1,60}$/.test(data.error)) code = data.error;
        if (typeof data.retryAfter === 'number' && Number.isFinite(data.retryAfter)) retryAfter = data.retryAfter;
      }
    } catch { /* A gateway may return HTML or JSON with a different shape. */ }
    const headerDelay = Number(context.headers.get('retry-after'));
    if (retryAfter <= 0 && Number.isFinite(headerDelay) && headerDelay > 0) retryAfter = headerDelay;
    if (context.status === 401) code = 'unauthorized';
    else if (context.status === 429 && code === 'network_error') code = 'rate_limit';
    else if (context.status === 404 && code === 'network_error') code = 'function_unavailable';
    const platform = context.headers.get('sb-error-code');
    if (platform === 'WORKER_LIMIT' || platform === 'WORKER_RESOURCE_LIMIT') code = 'hosted_runtime_limit';
    if (platform === 'IDLE_TIMEOUT') code = 'hosted_request_timeout';
  }
  return { code, retryAfter: Math.max(0, Math.min(3600, Math.ceil(retryAfter))) };
}
const explanationErrors: Record<string, string> = {
  unauthorized: 'سجّل الدخول باستخدام Google لاستخدام الشرح بالذكاء الاصطناعي.',
  origin_forbidden: 'عنوان الموقع غير مسموح في إعدادات خدمة الشرح. تواصل مع المشرف.',
  server_configuration: 'إعدادات خدمة الشرح غير مكتملة. تواصل مع المشرف.',
  migration_required: 'يلزم تحديث قاعدة البيانات لتشغيل خدمة الشرح. تواصل مع المشرف.',
  rate_limit: 'أرسلت طلبات كثيرة أو الخدمة محدودة الحصة. انتظر قليلاً ثم حاول مرة أخرى.',
  daily_call_limit: 'تم بلوغ حد الذكاء الاصطناعي اليومي للمشروع. حاول غداً دون تفعيل الفوترة.',
  model_unavailable: 'لا يتوفر نموذج Flash مناسب حالياً. تواصل مع المشرف للتحقق من الحصة والنماذج المتاحة.',
  provider_rejected: 'رفض مزوّد الذكاء الاصطناعي الطلب. يلزم التحقق من النموذج والمفتاح والحصة المجانية.',
  provider_unavailable: 'خدمة الذكاء الاصطناعي مشغولة مؤقتاً. حاول لاحقاً.',
  provider_rate_limited: 'الحصة المجانية مشغولة. انتظر قليلاً ثم حاول مجدداً دون تفعيل الفوترة.',
  provider_timeout: 'انتهت مهلة إعداد الشرح. حاول مرة أخرى لاحقاً.',
  provider_network_error: 'تعذّر الاتصال بمزوّد الشرح. حاول لاحقاً.',
  provider_invalid_response: 'لم يصل شرح صالح من الخدمة. حاول مرة أخرى لاحقاً.',
  incomplete_output: 'لم يكتمل الشرح، ولم نعرض إجابة مبتورة. حاول لاحقاً أو اختر تبسيطاً.',
  invalid_context: 'بيانات السؤال أو الإجابة غير صالحة للشرح. تواصل مع المشرف.',
  context_unavailable: 'تعذّر تحميل سياق السؤال من قاعدة البيانات. حاول لاحقاً أو تواصل مع المشرف.',
  exam_open: 'لديك امتحان مفتوح يتضمن هذا السؤال. أنهِ الامتحان أو ابدأ من جديد قبل طلب الشرح.',
  not_found: 'هذا السؤال لم يعد متاحاً للشرح.',
  invalid_request: 'طلب الشرح غير صالح. أعد فتح السؤال ثم حاول مرة أخرى.',
  function_unavailable: 'خدمة الشرح غير منشورة أو غير متاحة. تواصل مع المشرف.',
  hosted_runtime_limit: 'توقفت خدمة الشرح بسبب حدود التشغيل المجانية. حاول لاحقاً.',
  hosted_request_timeout: 'انتهت مهلة خدمة الشرح. حاول لاحقاً.',
};
export class AiExplainError extends UserError {
  code: string;
  constructor(code: string) {
    super(explanationErrors[code] ?? 'تعذّر الاتصال بخدمة الشرح. حاول مرة أخرى لاحقاً.');
    this.code = code;
  }
}
