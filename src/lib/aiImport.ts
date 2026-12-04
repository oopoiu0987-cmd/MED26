import { supabase } from './supabase';
import { validatePdf } from './pdfRules';
import { UserError } from './errors';
import { edgeFailure } from './aiRequestErrors';
import { retryCountdown } from '../../supabase/functions/ai-import/core';
import type { DraftQuestion } from './questionImport';
export { explanation as aiExplanation } from '../../supabase/functions/ai-import/core';
export { reviewShape } from '../../supabase/functions/ai-import/core';
export type { AiQuestion } from '../../supabase/functions/ai-import/core';
import type { AiQuestion } from '../../supabase/functions/ai-import/core';
export interface ReviewQuestion extends AiQuestion {
  selected: boolean;
  reviewed: boolean;
}
export interface AiStatus {
  job: {
    id: string;
    bankId: string;
    bucket: 'question-pdfs' | 'ai-import-pdfs';
    path: string;
    status: 'pending' | 'complete' | 'cancelled' | 'imported';
    completed: number;
    total: number;
    pages: number;
    coveredPages: number;
    mode: string;
    error: string | null;
    importedCount: number | null;
    review: ReviewQuestion[] | null;
    retryLimitReached?: boolean;
    recoveryAvailable?: boolean;
    adaptive?: boolean;
    completedParts?: number;
    retryAfter?: number;
  };
  questions: AiQuestion[];
  warnings: string[];
}
const errors: Record<string, string> = {
  unauthorized: 'انتهت الجلسة. سجّل الدخول مجدداً.',
  forbidden: 'هذه الخدمة للمالك والمشرفين فقط.',
  origin_forbidden: 'لم يُضف عنوان الموقع إلى إعدادات الاستيراد.',
  staging_configuration_invalid: 'إعدادات الاستيراد التجريبي غير صالحة. تحقق من هوية المشروع وقائمة عناوين المعاينة دون تغيير إعدادات الإنتاج.',
  server_configuration: 'إعدادات خدمة الذكاء الاصطناعي غير مكتملة.',
  invalid_pdf: 'الملف تالف أو مشفّر أو ليس PDF صالحاً.',
  source_unavailable: 'تعذّر تنزيل المصدر. تحقق من الاتصال ثم استأنف المهمة.',
  invalid_source: 'الملف غير متاح أو لا تملك صلاحية استخدامه.',
  pdf_page_limit: 'الحد الأقصى 100 صفحة. قسّم الملف ثم أعد المحاولة.',
  batch_size_limit: 'صور هذا الجزء كبيرة جداً. اضغط PDF أو قسّمه.',
  incomplete_output: 'لم يكتمل الجزء. لم تُحفظ أسئلة جزئية منه. أعد المحاولة أو قسّم الملف.',
  invalid_output: 'الاستجابة غير صالحة. أعد المحاولة أو قسّم الملف.',
  provider_busy: 'الخدمة مشغولة. انتظر ثم أعد المحاولة.',
  provider_rejected: 'رفض مزوّد الذكاء الاصطناعي الطلب. تحقق من توفر النموذج والحصة المجانية.',
  processing_timeout: 'انتهت مهلة الجزء. يمكنك إعادة المحاولة دون تكرار الأجزاء المكتملة.',
  rate_limit: 'انتظر قليلاً قبل معالجة الجزء التالي.',
  daily_call_limit: 'تم بلوغ حد الاستخدام اليومي للمشروع. استأنف غداً.',
  daily_job_limit: 'تم بلوغ حد المهام اليومي (3 افتراضياً). يمكنك استئناف مهمة سابقة.',
  hosted_runtime_limit:
    'أوقفت منصة Supabase الطلب بسبب حد موارد التشغيل. النتائج السابقة محفوظة؛ أعد فتح المهمة بعد انتهاء القفل.',
  hosted_request_timeout: 'انتهت مهلة الطلب في منصة Supabase. أعد فتح المهمة للتحقق من النتائج المحفوظة.',
  request_limit: 'طلبات كثيرة. انتظر دقيقة.',
  job_size_limit: 'نتائج الملف كبيرة جداً. قسّم PDF إلى ملفات أصغر.',
  retry_limit:
    'استُنفدت محاولات هذا الجزء. الانتظار لا يعيد المحاولات؛ استخدم الاسترداد المحدود مع الاحتفاظ بالنتائج المكتملة.',
  recovery_limit:
    'استُنفدت فرص الاسترداد لهذا الجزء. النتائج محفوظة؛ يلزم فحص المصدر أو إعدادات الخدمة قبل المتابعة.',
  provider_timeout: 'انتهت مهلة Gemini. حُفظت النتائج المكتملة وستُستخدم صفحة هدف واحدة عند الاستئناف.',
  provider_network_error: 'تعذّر الاتصال بـ Gemini. النتائج المكتملة محفوظة؛ حاول لاحقاً.',
  provider_rate_limited:
    'رفض Gemini الطلب بسبب الحصة أو معدل الطلبات. انتظر المدة المحددة دون ترقية أو تفعيل الفوترة.',
  provider_unavailable: 'حدث عطل مؤقت لدى Gemini. انتظر ثم استأنف المهمة.',
  internal_processing_error:
    'حدث خطأ داخلي أثناء معالجة الملف، وليس انتهاء مهلة Gemini. النتائج المكتملة محفوظة.',
  persistence_error: 'تعذّر تأكيد حفظ النتيجة. حدّث المهمة وتحقق من التقدم قبل إعادة المحاولة.',
  migration_required: 'يلزم تطبيق ترحيل الاسترداد 0008 قبل استخدام هذا الإصدار.',
  request_budget_exhausted:
    'استغرق تجهيز الطلب وقتاً طويلاً. أُوقفت المعالجة قبل تجاوز حد التشغيل؛ استأنف لاحقاً.',
  batch_busy: 'هذا الجزء قيد المعالجة. انتظر حتى تنتهي المهلة ثم استأنف.',
  source_changed: 'تغيّر الملف الأصلي. ألغِ المهمة وابدأ مجدداً.',
  unpublish_before_import: 'ألغِ نشر البنك أولاً قبل استيراد أسئلة الذكاء الاصطناعي.',
  model_unavailable: 'لا يتوفر نموذج Flash مناسب في قائمة Gemini الحالية. تحقق من النماذج والحصة المجانية دون تفعيل الفوترة.',
  provider_invalid_response: 'استجابة مزوّد الذكاء الاصطناعي غير صالحة. النتائج المكتملة محفوظة.',
  function_unavailable: 'خدمة الاستيراد غير منشورة أو غير متاحة. تواصل مع المشرف.',
  invalid_request: 'إعدادات الطلب غير صالحة. تحقق من المصدر وعدد الأسئلة وأرقام صفحات مفتاح الإجابات.',
  invalid_json: 'تعذّر قراءة الاستجابة. النتائج المكتملة محفوظة؛ تحقق من المهمة قبل الاستئناف.',
  invalid_source_page: 'أرجع الذكاء الاصطناعي سؤالاً خارج نطاق الصفحات المطلوب؛ لم يُحفظ الجزء.',
  invalid_answer: 'أرجع الذكاء الاصطناعي إجابة غير صالحة؛ لم يُحفظ الجزء.',
  explanation_limit: 'تجاوز شرح أحد الأسئلة الحد المسموح؛ لم يُحفظ الجزء. استأنف بدفعات أصغر.',
  lease_lost: 'انتهى قفل المعالجة قبل تأكيد الحفظ. حدّث المهمة قبل إعادة المحاولة.',
  not_found: 'لم تُعثر على المهمة المحفوظة أو لا تملكها.',
  not_pending: 'المهمة ليست قيد المعالجة. حدّث حالتها.',
  recovery_not_needed: 'لا تحتاج المهمة إلى استرداد الآن. حدّث حالتها ثم استأنف.',
  invalid_review: 'بيانات المراجعة غير صالحة أو كبيرة جداً؛ لم تُحفظ.',
  import_failed: 'تعذّر اعتماد الأسئلة. النتائج محفوظة؛ تحقق من اكتمال السؤال والإجابة وحالة نشر البنك.',
  save_failed: 'تعذّر حفظ المراجعة. لا تغلق النافذة قبل إعادة المحاولة.',
};
export class AiRequestError extends UserError {
  constructor(
    public code: string,
    public retryAfter = 0,
  ) {
    super(errors[code] ?? 'تعذّر إتمام الطلب. تحقق من الاتصال وإعدادات الخدمة ثم أعد المحاولة.');
    this.retryAfter = retryCountdown(code, retryAfter);
  }
}
export async function aiRequest<T>(body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new AiRequestError('server_configuration');
  const { data: auth, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !auth.session || auth.session.user.is_anonymous) throw new AiRequestError('unauthorized');
  const { data, error } = await supabase.functions.invoke('ai-import', {
    body, headers: { Authorization: `Bearer ${auth.session.access_token}` },
  });
  if (error) {
    const { code, retryAfter } = await edgeFailure(error);
    throw new AiRequestError(code, retryAfter);
  }
  if (data?.error) throw new AiRequestError(data.error, data.retryAfter);
  if (!data || typeof data !== 'object') throw new AiRequestError('invalid_output');
  return data as T;
}
export async function uploadAiPdf(bankId: string, file: File) {
  const problem = validatePdf(file);
  if (problem) throw new UserError(problem);
  if (!supabase) throw new AiRequestError('server_configuration');
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new AiRequestError('unauthorized');
  const path = `${data.user.id}/${bankId}/${crypto.randomUUID()}.pdf`;
  const result = await supabase.storage
    .from('ai-import-pdfs')
    .upload(path, file, { contentType: 'application/pdf', upsert: false });
  if (result.error) throw new AiRequestError('invalid_source');
  return path;
}
export async function removeAiPdf(path: string) {
  if (supabase) await supabase.storage.from('ai-import-pdfs').remove([path]);
}
export function stemKey(body: string) {
  return body.trim().replace(/\s+/g, ' ').toLowerCase();
}
export function duplicateIndices(questions: { body: string }[], existing: { body: string }[]) {
  const seen = new Set(existing.map((q) => stemKey(q.body)));
  const duplicates = new Set<number>();
  questions.forEach((q, i) => {
    const key = stemKey(q.body);
    if (seen.has(key)) duplicates.add(i);
    seen.add(key);
  });
  return duplicates;
}
export async function approveAiQuestions(jobId: string, drafts: DraftQuestion[]) {
  if (!supabase) throw new AiRequestError('server_configuration');
  const { data, error } = await supabase.rpc('ai_import_approve', {
    p_job: jobId,
    p_items: drafts.map((q) => ({
      body: q.body,
      choices: q.choices,
      correct_index: q.correctIndex,
      explanation: q.explanation,
    })),
  });
  if (error) throw new AiRequestError(errors[error.message] ? error.message : 'import_failed');
  if (typeof data !== 'number' || !Number.isInteger(data) || data < 0) throw new AiRequestError('persistence_error');
  return data;
}
export async function saveAiReview(jobId: string, questions: ReviewQuestion[]) {
  if (!supabase) throw new AiRequestError('server_configuration');
  const { error } = await supabase.rpc('ai_import_save_review', { p_job: jobId, p_review: questions });
  if (error) throw new AiRequestError(errors[error.message] ? error.message : 'save_failed');
}

export async function aiSourceUrl(job: AiStatus['job']) {
  if (!supabase) throw new AiRequestError('server_configuration');
  const { data, error } = await supabase.storage.from(job.bucket).createSignedUrl(job.path, 120);
  if (error || !data) throw new AiRequestError('invalid_source');
  return data.signedUrl;
}
