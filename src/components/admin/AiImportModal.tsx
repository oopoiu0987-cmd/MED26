import { useEffect, useRef, useState } from 'react';
import Modal from '../Modal';
import { ActionButton, Field, Notice, inputCls } from './ui';
import { validateDraft } from '../../lib/questionImport';
import {
  aiRequest,
  aiSourceUrl,
  uploadAiPdf,
  approveAiQuestions,
  saveAiReview,
  aiExplanation,
  duplicateIndices,
  reviewShape,
  AiRequestError,
  type AiStatus,
  type ReviewQuestion,
} from '../../lib/aiImport';

interface Props {
  bankId: string;
  pdfPath: string | null;
  published: boolean;
  existing: { body: string }[];
  onClose: () => void;
  onImported: (count: number) => void;
}
export default function AiImportModal({ bankId, pdfPath, published, existing, onClose, onImported }: Props) {
  const [source, setSource] = useState(pdfPath ? 'attached' : 'upload');
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<'extract' | 'generate'>('extract');
  const [count, setCount] = useState(10);
  const [keyPages, setKeyPages] = useState('');
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [review, setReview] = useState<ReviewQuestion[]>([]);
  const [jobs, setJobs] = useState<{ id: string; status: string; created_at: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const [retryBlocked, setRetryBlocked] = useState(false);
  const [saved, setSaved] = useState(false);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const stop = useRef(false);
  const mounted = useRef(true);
  const active = useRef(false);
  useEffect(() => {
    mounted.current = true;
    aiRequest<{ jobs: typeof jobs }>({ action: 'list', bankId })
      .then((r) => {
        if (mounted.current) setJobs(r.jobs);
      })
      .catch((e: unknown) => {
        if (mounted.current) showError(e);
      });
    return () => {
      mounted.current = false;
      stop.current = true;
    };
  }, [bankId]);
  useEffect(() => {
    if (wait <= 0) return;
    const timer = window.setTimeout(() => setWait((v) => Math.max(0, v - 1)), 1000);
    return () => clearTimeout(timer);
  }, [wait]);
  const apply = (next: AiStatus) => {
    if (status?.job.id !== next.job.id) setSourceUrl(null);
    setSaved(false);
    setStatus(next);
    setRetryBlocked(Boolean(next.job.retryLimitReached));
    setWait(next.job.retryLimitReached ? 0 : next.job.retryAfter ?? 0);
    setError(next.job.error ? new AiRequestError(next.job.error).message : null);
    if (next.job.status === 'complete') {
      const persisted = next.job.review;
      if (persisted && (!Array.isArray(persisted) || !persisted.every(reviewShape))) {
        setError('المراجعة المحفوظة القديمة غير صالحة للعرض. لم تُحذف؛ عُرضت النتائج الأصلية لتراجعها من جديد.');
        setReview(next.questions.map(q => ({ ...q, selected: false, reviewed: false })));
      } else setReview(persisted ?? next.questions.map(q => ({ ...q, selected: false, reviewed: false })));
    } else setReview([]);
  };
  const showError = (e: unknown) => {
    setError(e instanceof Error ? e.message : 'تعذّر إتمام الطلب.');
    if (e instanceof AiRequestError) {
      if (['retry_limit', 'recovery_limit'].includes(e.code)) {
        setRetryBlocked(true);
        setWait(0);
      } else setWait(v => Math.max(v, e.retryAfter));
    }
  };
  const run = async (id: string) => {
    if (active.current) return;
    active.current = true;
    stop.current = false;
    setRunning(true);
    setError(null);
    try {
      while (!stop.current && mounted.current) {
        const next = await aiRequest<AiStatus>({ action: 'process', jobId: id });
        if (!mounted.current) break;
        apply(next);
        if (next.job.status !== 'pending') break;
        // Free-tier pacing: short cancellable ticks keep pause responsive.
        setWait(30);
        for (let i = 0; i < 30 && !stop.current; i++)
          await new Promise((resolve) => window.setTimeout(resolve, 1000));
      }
    } catch (e) {
      if (mounted.current) {
        try {
          const next = await aiRequest<AiStatus>({ action: 'status', jobId: id });
          if (mounted.current) apply(next);
        } catch {
          /* Keep original failure. */
        }
        if (mounted.current) showError(e);
      }
    } finally {
      active.current = false;
      if (mounted.current) setRunning(false);
    }
  };
  const start = async () => {
    setBusy(true);
    setError(null);
    let uploaded: string | null = null;
    try {
      if (source === 'upload') {
        if (!file) throw new Error('اختر ملف PDF أولاً.');
        uploaded = await uploadAiPdf(bankId, file);
      }
      const next = await aiRequest<AiStatus>({
        action: 'start',
        bankId,
        bucket: source === 'attached' ? 'question-pdfs' : 'ai-import-pdfs',
        path: uploaded ?? pdfPath,
        mode,
        count,
        keyPages:
          mode === 'extract' && keyPages.trim() ? keyPages.split(',').map((s) => Number(s.trim())) : [],
        privacyAccepted: consent,
      });
      apply(next);
      // The server cleans up confirmed duplicate uploads using the canonical job path.
      // Processing begins only after the admin sees the actual page coverage.
    } catch (e) {
      showError(e);
      // A lost response may follow a committed job. Deleting its PDF would destroy recovery.
      if (uploaded) setError(current => `${current ?? 'تعذّر تأكيد إنشاء المهمة.'} لم يُحذف PDF حفاظاً على أي مهمة محفوظة؛ أعد فتح النافذة وتحقق من المهام السابقة قبل البدء مجدداً.`);
    } finally {
      setBusy(false);
    }
  };
  const resume = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      apply(await aiRequest<AiStatus>({ action: 'status', jobId: id }));
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };
  const recover = async () => {
    if (!status) return;
    setBusy(true);
    setError(null);
    try {
      apply(await aiRequest<AiStatus>({ action: 'recover', jobId: status.job.id }));
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };
  const cancel = async () => {
    if (!status) return;
    stop.current = true;
    setBusy(true);
    setError(null);
    try {
      apply(await aiRequest<AiStatus>({ action: 'cancel', jobId: status.job.id }));
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };
  const duplicates = duplicateIndices(review, existing);
  const valid = (q: ReviewQuestion) =>
    !validateDraft({ ...q, correctIndex: q.correctIndex ?? -1, explanation: aiExplanation(q) }).length;
  const selected = review.filter(
    (q, i) =>
      q.selected && valid(q) && !duplicates.has(i) && (!(q.warning || q.imageDependent) || q.reviewed),
  );
  const edit = (index: number, patch: Partial<ReviewQuestion>) => {
    setSaved(false);
    setReview((qs) =>
      qs.map((q, i) => (i === index ? { ...q, ...patch, selected: false, reviewed: false } : q)),
    );
  };
  const importSelected = async () => {
    if (!status || !selected.length) return;
    setBusy(true);
    setError(null);
    try {
      const n = await approveAiQuestions(
        status.job.id,
        selected.map((q) => ({ ...q, correctIndex: q.correctIndex!, explanation: aiExplanation(q) })),
      );
      onImported(n);
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };
  const close = () => {
    if (busy || running) return;
    onClose();
  };
  return (
    <Modal title="الاستيراد الذكي بالذكاء الاصطناعي" onClose={close} wide className="ai-import-glass">
      <div className="space-y-6">
        <div className="rounded-3xl border border-accent/30 bg-gradient-to-bl from-accent/15 via-surface to-surface p-5 shadow-lg shadow-accent/5">
          <p className="font-semibold text-accent">من المصدر إلى أسئلة تستحق المراجعة</p>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            PDF ← معالجة على دفعات ← مراجعة وتحرير ← اعتماد وإضافة للمسودة
          </p>
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        {!status && (
          <>
            {jobs.length > 0 && (
              <Field id="ai-resume" label="استئناف مهمة محفوظة">
                <select
                  id="ai-resume"
                  className={inputCls}
                  disabled={busy}
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) void resume(e.target.value);
                  }}
                >
                  <option value="">اختر مهمة سابقة</option>
                  {jobs.map((j) => (
                    <option value={j.id} key={j.id}>
                      {new Date(j.created_at).toLocaleDateString('ar')} · {j.status} · {j.id.slice(0, 8)}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <fieldset disabled={busy} className="space-y-4">
              <legend className="mb-3 font-semibold">١ · المصدر وطريقة المعالجة</legend>
              <div className="flex flex-wrap gap-4 text-sm">
                {pdfPath && (
                  <label>
                    <input
                      type="radio"
                      name="ai-source"
                      checked={source === 'attached'}
                      onChange={() => setSource('attached')}
                    />{' '}
                    PDF المرفق بالبنك
                  </label>
                )}
                <label>
                  <input
                    type="radio"
                    name="ai-source"
                    checked={source === 'upload'}
                    onChange={() => setSource('upload')}
                  />{' '}
                  رفع PDF جديد
                </label>
              </div>
              {source === 'upload' && (
                <div className="rounded-2xl border-2 border-dashed border-accent/30 bg-accent/5 p-5">
                  <label htmlFor="ai-pdf" className="mb-3 block text-sm">
                    PDF خاص · حتى 20 ميغابايت و100 صفحة
                  </label>
                  <input
                    id="ai-pdf"
                    type="file"
                    accept="application/pdf,.pdf"
                    className="w-full text-sm file:me-3 file:rounded-full file:border-0 file:bg-accent/15 file:p-3 file:text-accent"
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  />
                </div>
              )}
              <Field id="ai-mode" label="طريقة المعالجة">
                <select
                  id="ai-mode"
                  className={inputCls}
                  value={mode}
                  onChange={(e) => setMode(e.target.value as typeof mode)}
                >
                  <option value="extract">استخراج الأسئلة الأصلية والخيارات كما هي</option>
                  <option value="generate">توليد أسئلة من المحاضرة</option>
                </select>
              </Field>
              {mode === 'extract' && (
                <Field
                  id="ai-keys"
                  label="صفحات مفتاح الإجابات (اختياري)"
                  hint="إذا كانت الإجابات في نهاية الملف، أدخل رقمي صفحتين كحد أقصى مفصولين بفاصلة إنجليزية، مثل 19,20. دون مفتاح متاح تُترك الإجابات للمراجعة."
                >
                  <input
                    id="ai-keys"
                    dir="ltr"
                    className={inputCls}
                    value={keyPages}
                    onChange={(e) => setKeyPages(e.target.value)}
                  />
                </Field>
              )}
              {mode === 'generate' && (
                <Field id="ai-count" label="عدد الأسئلة (١–٢٠)">
                  <input
                    id="ai-count"
                    type="number"
                    min={1}
                    max={20}
                    className={inputCls}
                    value={count}
                    onChange={(e) => setCount(Number(e.target.value))}
                  />
                  <p className="text-xs text-muted">
                    تغطي المعالجة أول {Math.min(100, count * 2) || 0} صفحة كحد أقصى. تُعرض التغطية الفعلية قبل
                    بدء المعالجة.
                  </p>
                </Field>
              )}
              <Notice tone="warning">
                ٢ · سيُرسل محتوى صفحات PDF إلى Google Gemini. قد تُستخدم بيانات الحصة المجانية لتحسين منتجات
                Google. ارفع فقط محتوى تملك حق مشاركته، دون بيانات مرضى أو معلومات شخصية. لا تُنشر الأسئلة
                تلقائياً.
              </Notice>
              <label className="flex items-start gap-3 text-sm">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />{' '}
                أوافق على إرسال الملف وأتعهد بمراجعة الدقة العلمية والإجابات.
              </label>
              <ActionButton
                variant="primary"
                disabled={
                  !consent ||
                  (source === 'upload' && !file) ||
                  !Number.isInteger(count) ||
                  count < 1 ||
                  count > 20
                }
                onClick={start}
              >
                {busy ? 'جارٍ تجهيز الملف…' : 'تأكيد وتجهيز المعالجة'}
              </ActionButton>
            </fieldset>
          </>
        )}
        {status && (
          <>
            <div className="space-y-3 rounded-2xl border border-border bg-accent/5 p-5" aria-live="polite">
              <p className="font-semibold">
                ٣ ·{' '}
                {status.job.status === 'complete'
                  ? 'اكتملت المعالجة — جاهزة للمراجعة'
                  : status.job.status === 'cancelled'
                    ? 'أُلغيت المهمة'
                    : status.job.status === 'imported'
                      ? 'استُوردت هذه المهمة سابقاً'
                      : running
                        ? 'جارٍ تحليل المصدر…'
                        : 'المهمة محفوظة — يمكنك بدء المعالجة أو استئنافها'}
              </p>
              <progress
                aria-label="تقدم المعالجة"
                max={status.job.total}
                value={status.job.completed}
                className="h-3 w-full accent-[rgb(var(--accent))]"
              />
              <p className="text-sm text-muted">
                {status.job.completed} / {status.job.total} دفعات · التغطية: {status.job.coveredPages} من{' '}
                {status.job.pages} صفحة
              </p>
              {status.job.coveredPages < status.job.pages && (
                <Notice tone="warning">
                  لن تُعالَج الصفحات بعد الصفحة {status.job.coveredPages}. لزيادة التغطية، قسّم المحاضرة إلى
                  ملفات.
                </Notice>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <ActionButton
                  size="sm"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      setSourceUrl(await aiSourceUrl(status.job));
                    } catch (e) {
                      showError(e);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  تجهيز رابط PDF للمراجعة
                </ActionButton>
                {sourceUrl && (
                  <a
                    className="text-sm font-semibold text-accent underline"
                    href={sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    فتح المصدر (الرابط صالح لدقيقتين)
                  </a>
                )}
              </div>
              {!retryBlocked && wait > 0 && (
                <p role="status" className="text-sm text-accent">
                  الانتظار للحصة المجانية: {wait} ثانية
                </p>
              )}
              {status.job.adaptive && (
                <Notice tone="warning">
                  المعالجة التكيفية: صفحة هدف واحدة لكل طلب. الأجزاء المكتملة محفوظة (
                  {status.job.completedParts ?? 0} في الدفعة الحالية).
                </Notice>
              )}
              {retryBlocked && (
                <Notice tone="warning">
                  توقفت المحاولات لهذا الجزء. لا توجد مهلة انتظار تعيدها تلقائياً؛ النتائج المكتملة محفوظة.
                </Notice>
              )}
              {retryBlocked && status.job.recoveryAvailable && (
                <ActionButton disabled={busy || running} onClick={recover}>
                  استرداد محدود بدفعات أصغر — الاحتفاظ بالنتائج
                </ActionButton>
              )}
              {status.job.status === 'pending' && (
                <div className="flex flex-wrap gap-2">
                  <ActionButton
                    variant="primary"
                    disabled={busy || running || wait > 0 || retryBlocked}
                    onClick={() => run(status.job.id)}
                  >
                    بدء / استئناف المعالجة
                  </ActionButton>
                  <ActionButton
                    disabled={!running}
                    onClick={() => {
                      stop.current = true;
                    }}
                  >
                    إيقاف بعد الدفعة الحالية
                  </ActionButton>
                  <ActionButton variant="danger" disabled={busy || running} onClick={cancel}>
                    إلغاء المهمة
                  </ActionButton>
                </div>
              )}
            </div>
            {status.warnings.map((w, i) => (
              <Notice key={i} tone="warning">
                <span dir="ltr" lang="en" className="block text-left">
                  {w}
                </span>
              </Notice>
            ))}
            {status.job.status === 'complete' && (
              <>
                <Notice tone="warning">
                  ٤ · راجع كل سؤال مقابل PDF. الإجابات المفقودة لا تُخمن، والصور لا تُنسخ مع الأسئلة. احفظ
                  المراجعة قبل الإغلاق لحفظ تعديلاتك. اعتماد مجموعة ينهي استيراد هذه المهمة.
                </Notice>
                {!review.length && (
                  <Notice tone="warning">
                    لم تُعثر على أسئلة في هذا المصدر. راجع PDF أو اختر وضع التوليد.
                  </Notice>
                )}
                <div className="space-y-4">
                  {review.map((q, i) => (
                    <details
                      key={i}
                      className="rounded-2xl border border-accent/20 bg-surface p-4 shadow-sm"
                      open={review.length === 1}
                    >
                      <summary className="cursor-pointer text-sm font-semibold">
                        <span>
                          {i + 1} · صفحة {q.sourcePage} {duplicates.has(i) ? '· مكرر' : ''}{' '}
                          {q.warning || q.imageDependent ? '· يحتاج مراجعة' : ''}{' '}
                          {q.selected ? '· معتمد' : ''}
                        </span>
                        <span dir="ltr" lang="en" className="mt-2 block truncate text-left font-normal">
                          {q.body}
                        </span>
                      </summary>
                      <fieldset disabled={busy} className="mt-4 space-y-3">
                        {duplicates.has(i) && (
                          <Notice tone="warning">سؤال مكرر في البنك أو هذه المعاينة. لن يُستورد.</Notice>
                        )}
                        {q.warning && (
                          <Notice tone="warning">
                            <span dir="ltr" lang="en" className="block text-left">
                              {q.warning}
                            </span>
                          </Notice>
                        )}
                        {q.imageDependent && (
                          <Notice tone="warning">
                            يعتمد هذا السؤال على صورة. افتح PDF وتأكد من أن السؤال صالح للاستخدام قبل
                            الاعتماد.
                          </Notice>
                        )}
                        <div dir="ltr" lang="en" className="space-y-3 text-left">
                          <Field id={`ai-body-${i}`} label="Question stem">
                            <textarea
                              id={`ai-body-${i}`}
                              className={inputCls}
                              rows={3}
                              maxLength={5000}
                              value={q.body}
                              onChange={(e) => edit(i, { body: e.target.value })}
                            />
                          </Field>
                          {q.choices.map((choice, c) => (
                            <div className="flex gap-2" key={c}>
                              <input
                                type="radio"
                                name={`answer-${i}`}
                                aria-label={`Option ${c + 1} is correct`}
                                checked={q.correctIndex === c}
                                onChange={() => edit(i, { correctIndex: c })}
                              />
                              <input
                                aria-label={`Option ${c + 1}`}
                                className={inputCls}
                                maxLength={1000}
                                value={choice}
                                onChange={(e) =>
                                  edit(i, {
                                    choices: q.choices.map((v, n) => (n === c ? e.target.value : v)),
                                  })
                                }
                              />
                              <ActionButton
                                size="sm"
                                disabled={q.choices.length <= 2}
                                onClick={() =>
                                  edit(i, {
                                    choices: q.choices.filter((_, n) => n !== c),
                                    distractors: q.distractors.filter((_, n) => n !== c),
                                    correctIndex: null,
                                  })
                                }
                              >
                                حذف
                              </ActionButton>
                            </div>
                          ))}
                          <ActionButton
                            size="sm"
                            disabled={q.choices.length >= 10}
                            onClick={() =>
                              edit(i, { choices: [...q.choices, ''], distractors: [...q.distractors, ''] })
                            }
                          >
                            إضافة خيار
                          </ActionButton>
                          {q.correctIndex === null && (
                            <p className="text-sm text-red-600 dark:text-red-300">
                              No confirmed answer. Select the correct option after checking the source.
                            </p>
                          )}
                        </div>
                        <div dir="rtl" lang="ar" className="space-y-3 text-right">
                          <Field id={`ai-exp-${i}`} label="الشرح العلمي — English medical terminology">
                            <textarea
                              id={`ai-exp-${i}`}
                              className={inputCls}
                              rows={4}
                              maxLength={2500}
                              value={q.explanation}
                              onChange={(e) => edit(i, { explanation: e.target.value })}
                            />
                          </Field>
                          {q.distractors.map((v, n) => (
                            <Field key={n} id={`ai-d-${i}-${n}`} label={`تفسير صحة أو خطأ الخيار ${n + 1}`}>
                              <textarea
                                id={`ai-d-${i}-${n}`}
                                className={inputCls}
                                maxLength={500}
                                value={v}
                                onChange={(e) =>
                                  edit(i, {
                                    distractors: q.distractors.map((d, j) => (j === n ? e.target.value : d)),
                                  })
                                }
                              />
                            </Field>
                          ))}
                          <Field id={`ai-hy-${i}`} label="نقطة امتحانية — High-Yield Exam Point">
                            <textarea
                              id={`ai-hy-${i}`}
                              className={inputCls}
                              maxLength={500}
                              value={q.highYield}
                              onChange={(e) => edit(i, { highYield: e.target.value })}
                            />
                          </Field>
                          <p dir="ltr" lang="en" className="text-left text-xs text-muted">
                            Answer key evidence: {q.answerEvidence || 'Not supplied'} · Source: PDF p.{' '}
                            {q.sourcePage}
                          </p>
                        </div>
                        {(q.warning || q.imageDependent) && (
                          <label className="flex gap-2 text-sm">
                            <input
                              type="checkbox"
                              checked={q.reviewed}
                              onChange={(e) => {
                                setSaved(false);
                                setReview((qs) =>
                                  qs.map((v, j) =>
                                    j === i ? { ...v, reviewed: e.target.checked, selected: false } : v,
                                  ),
                                );
                              }}
                            />{' '}
                            راجعت التحذير والمصدر وصلاحية السؤال دون الصورة.
                          </label>
                        )}
                        {!valid(q) && (
                          <p role="status" className="text-sm text-red-600 dark:text-red-300">
                            أكمل السؤال والخيارات والإجابة، واجعل الشرح النهائي ضمن 5000 حرف.
                          </p>
                        )}
                        <label className="flex gap-2 text-sm font-semibold text-accent">
                          <input
                            type="checkbox"
                            checked={q.selected}
                            disabled={
                              !valid(q) ||
                              duplicates.has(i) ||
                              Boolean((q.warning || q.imageDependent) && !q.reviewed)
                            }
                            onChange={(e) => {
                              setSaved(false);
                              setReview((qs) =>
                                qs.map((v, j) => (j === i ? { ...v, selected: e.target.checked } : v)),
                              );
                            }}
                          />{' '}
                          أعتمد هذا السؤال وأختاره للاستيراد
                        </label>
                      </fieldset>
                    </details>
                  ))}
                </div>
                {published && (
                  <Notice tone="warning">
                    البنك منشور. ألغِ نشره من المحرر قبل الاستيراد، ثم أعد فتح المهمة المحفوظة.
                  </Notice>
                )}
                <div className="flex flex-wrap gap-3">
                  <ActionButton
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      setError(null);
                      try {
                        await saveAiReview(status.job.id, review);
                        setSaved(true);
                      } catch (e) {
                        showError(e);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {saved ? 'حُفظت المراجعة' : 'حفظ المراجعة'}
                  </ActionButton>
                  <ActionButton
                    variant="primary"
                    disabled={busy || published || !selected.length}
                    onClick={importSelected}
                  >
                    {busy ? 'جارٍ الحفظ…' : `٥ · استيراد ${selected.length} سؤالاً معتمداً إلى المسودة`}
                  </ActionButton>
                </div>
              </>
            )}
          </>
        )}
        <ActionButton variant="ghost" disabled={busy || running} onClick={close}>
          إغلاق — تبقى المهمة محفوظة
        </ActionButton>
      </div>
    </Modal>
  );
}
