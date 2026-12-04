import { useId, useRef, useState } from 'react';
import Modal from '../Modal';
import ConfirmDialog from '../ConfirmDialog';
import { describeError } from '../../lib/errors';
import { IMPORT_LIMITS, parseQuestionJson, type ImportResult } from '../../lib/questionImport';
import { importQuestions } from '../../lib/admin';
import { ActionButton, Notice, inputCls } from './ui';

const EXAMPLE = `[
  {
    "body": "ما وظيفة الكبد؟",
    "choices": ["تنقية الدم", "هضم الطعام", "ضخ الدم"],
    "correctIndex": 0,
    "explanation": "اختياري"
  }
]`;

interface Props {
  bankId: string;
  currentCount: number;
  onImported: (count: number) => void;
  onClose: () => void;
}

export default function JsonImportModal({ bankId, currentCount, onImported, onClose }: Props) {
  const id = useId();
  const fileReadVersion = useRef(0);
  const [reading, setReading] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [mode, setMode] = useState<'append' | 'replace'>('append');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);

  const onFile = async (file: File | undefined) => {
    const version = ++fileReadVersion.current;
    setError(null);
    setResult(null);
    setReading(false);
    setFileName(null);
    if (!file) return;
    setFileName(file.name);
    if (file.size > IMPORT_LIMITS.maxBytes) {
      setError('حجم الملف يتجاوز 5 ميغابايت.');
      return;
    }
    setReading(true);
    try {
      const text = await file.text();
      if (version === fileReadVersion.current) setResult(parseQuestionJson(text, file.size));
    } catch (err) {
      console.error(err);
      if (version === fileReadVersion.current) setError('تعذّرت قراءة الملف.');
    } finally { if (version === fileReadVersion.current) setReading(false); }
  };

  const canImport = Boolean(result && result.issues.length === 0 && result.questions.length > 0) && !busy && !reading;

  const doImport = async () => {
    if (!result || !canImport) return;
    setConfirmReplace(false);
    setBusy(true);
    setError(null);
    try {
      const count = await importQuestions(bankId, result.questions, mode);
      onImported(count);
    } catch (err) {
      console.error(err);
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="استيراد أسئلة من JSON" onClose={() => !busy && onClose()} wide>
      <div className="space-y-6">
        <div className="space-y-2">
          <label htmlFor={`${id}-file`} className="text-sm font-medium">
            ملف JSON
          </label>
          <input
            id={`${id}-file`}
            type="file"
            accept="application/json,.json"
            disabled={busy}
            onChange={(e) => onFile(e.target.files?.[0])}
            className="block w-full text-sm text-muted file:me-4 file:rounded-full file:border-0 file:bg-accent/10 file:px-4 file:py-2 file:font-semibold file:text-accent"
          />
          <details className="text-xs text-muted">
            <summary className="cursor-pointer hover:text-fg">شكل الملف المطلوب</summary>
            <pre dir="ltr" className={`${inputCls} mt-2 overflow-x-auto whitespace-pre font-mono text-xs`}>
              {EXAMPLE}
            </pre>
          </details>
        </div>

        {reading && <Notice tone="warning">جارٍ قراءة الملف…</Notice>}
        {error && <Notice tone="error">{error}</Notice>}

        {result && (
          <div className="space-y-4">
            {result.issues.length > 0 ? (
              <Notice tone="error">
                <p className="mb-2 font-semibold">تم العثور على {result.issues.length} مشكلة. أصلح الملف ثم أعد رفعه.</p>
                <ul className="max-h-40 list-disc space-y-1 overflow-y-auto ps-5">
                  {result.issues.slice(0, 50).map((issue, i) => (
                    <li key={i}>
                      {issue.line > 0 ? `السؤال ${issue.line}: ` : ''}
                      {issue.message}
                    </li>
                  ))}
                </ul>
              </Notice>
            ) : (
              <Notice tone="success">
                {fileName} — {result.questions.length} سؤالاً جاهزاً للاستيراد.
              </Notice>
            )}

            {result.questions.length > 0 && (
              <div className="max-h-72 overflow-auto rounded-2xl border border-border">
                <table className="w-full text-start text-sm">
                  <thead className="sticky top-0 bg-surface text-xs text-muted">
                    <tr>
                      <th className="px-3 py-2 text-start font-medium">#</th>
                      <th className="px-3 py-2 text-start font-medium">السؤال</th>
                      <th className="px-3 py-2 text-start font-medium">الخيارات</th>
                      <th className="px-3 py-2 text-start font-medium">الإجابة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.questions.slice(0, 25).map((q, i) => (
                      <tr key={i} className="border-t border-border align-top">
                        <td className="px-3 py-2 text-muted">{i + 1}</td>
                        <td className="px-3 py-2">
                          <span className="line-clamp-2">{q.body || '—'}</span>
                        </td>
                        <td className="px-3 py-2 text-muted">{q.choices.length}</td>
                        <td className="px-3 py-2">{q.choices[q.correctIndex] ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {result.questions.length > 25 && (
                  <p className="border-t border-border px-3 py-2 text-xs text-muted">
                    يُعرض أول 25 سؤالاً من أصل {result.questions.length}.
                  </p>
                )}
              </div>
            )}

            <fieldset className="space-y-3">
              <legend className="mb-2 text-sm font-medium">طريقة الاستيراد</legend>
              <label className="flex items-start gap-3 text-sm">
                <input
                  type="radio"
                  disabled={busy}
                  name={`${id}-mode`}
                  checked={mode === 'append'}
                  onChange={() => setMode('append')}
                  className="mt-1 accent-[rgb(var(--accent))]"
                />
                <span>إضافة الأسئلة إلى الأسئلة الحالية ({currentCount}، بما فيها المؤرشفة)</span>
              </label>
              <label className="flex items-start gap-3 text-sm">
                <input
                  type="radio"
                  disabled={busy}
                  name={`${id}-mode`}
                  checked={mode === 'replace'}
                  onChange={() => setMode('replace')}
                  className="mt-1 accent-[rgb(var(--accent))]"
                />
                <span>
                  استبدال كل الأسئلة الحالية
                  <span className="block text-xs text-muted">سيُحذف السؤال الحالي وتقدم الطلاب المرتبط به.</span>
                </span>
              </label>
            </fieldset>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-3">
          <ActionButton variant="secondary" onClick={onClose} disabled={busy}>
            إلغاء
          </ActionButton>
          <ActionButton
            variant="primary"
            disabled={!canImport}
            onClick={() => (mode === 'replace' ? setConfirmReplace(true) : doImport())}
          >
            {busy ? 'جارٍ الاستيراد…' : 'استيراد'}
          </ActionButton>
        </div>
      </div>

      {confirmReplace && (
        <ConfirmDialog
          title="استبدال الأسئلة؟"
          message={`سيتم حذف ${currentCount} سؤالاً حالياً نهائياً (بما فيها المؤرشفة)، مع تقدم الطلاب وإشاراتهم المرجعية المرتبطة بها، ثم إضافة ${
            result?.questions.length ?? 0
          } سؤالاً من الملف. لا يمكن التراجع عن هذا الإجراء.`}
          confirmLabel="استبدال"
          danger
          busy={busy}
          onConfirm={doImport}
          onCancel={() => setConfirmReplace(false)}
        />
      )}
    </Modal>
  );
}
