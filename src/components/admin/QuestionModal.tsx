import { useId, useState, type FormEvent } from 'react';
import Modal from '../Modal';
import { describeError } from '../../lib/errors';
import { IMPORT_LIMITS, normalizeDraft, validateDraft, type DraftQuestion } from '../../lib/questionImport';
import type { AdminQuestion } from '../../lib/admin';
import { ActionButton, Field, inputCls } from './ui';

interface Props {
  initial?: AdminQuestion;
  onSave: (d: DraftQuestion) => Promise<void>;
  onClose: () => void;
}

export default function QuestionModal({ initial, onSave, onClose }: Props) {
  const id = useId();
  const [body, setBody] = useState(initial?.body ?? '');
  const [choices, setChoices] = useState<string[]>(initial?.choices ?? ['', '']);
  const [correct, setCorrect] = useState(initial?.correctIndex ?? 0);
  const [explanation, setExplanation] = useState(initial?.explanation ?? '');
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const setChoice = (i: number, value: string) => setChoices((cs) => cs.map((c, j) => (j === i ? value : c)));

  const removeChoice = (i: number) => {
    setChoices((cs) => cs.filter((_, j) => j !== i));
    setCorrect((c) => (c === i ? 0 : c > i ? c - 1 : c));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const draft = normalizeDraft({ body, choices, correctIndex: correct, explanation });
    const errors = validateDraft(draft);
    setProblems(errors);
    if (errors.length) return;
    setBusy(true);
    try {
      await onSave(draft);
      onClose();
    } catch (err) {
      console.error(err);
      setProblems([describeError(err)]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={initial ? 'تعديل السؤال' : 'إضافة سؤال'} onClose={() => !busy && onClose()} wide>
      <form onSubmit={submit} className="space-y-6" noValidate>
        <Field id={`${id}-body`} label="نص السؤال">
          <textarea
            id={`${id}-body`}
            className={`${inputCls} min-h-28 resize-y`}
            disabled={busy}
            dir="auto"
            maxLength={IMPORT_LIMITS.bodyMax}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            autoFocus
          />
        </Field>

        <fieldset className="space-y-3" disabled={busy}>
          <legend className="mb-2 text-sm font-medium">
            الخيارات — حدّد الإجابة الصحيحة
          </legend>
          {choices.map((choice, i) => (
            <div key={i} className="flex items-center gap-3">
              <input
                type="radio"
                name={`${id}-correct`}
                checked={correct === i}
                onChange={() => setCorrect(i)}
                aria-label={`الخيار ${i + 1} هو الإجابة الصحيحة`}
                className="h-4 w-4 shrink-0 accent-[rgb(var(--accent))]"
              />
              <input
                className={inputCls}
                value={choice}
                dir="auto"
                maxLength={IMPORT_LIMITS.choiceTextMax}
                placeholder={`الخيار ${i + 1}`}
                aria-label={`نص الخيار ${i + 1}`}
                onChange={(e) => setChoice(i, e.target.value)}
              />
              <ActionButton
                size="sm"
                variant="ghost"
                aria-label={`حذف الخيار ${i + 1}`}
                disabled={choices.length <= IMPORT_LIMITS.choiceMin}
                onClick={() => removeChoice(i)}
              >
                حذف
              </ActionButton>
            </div>
          ))}
          <ActionButton
            size="sm"
            variant="secondary"
            disabled={choices.length >= IMPORT_LIMITS.choiceMax}
            onClick={() => setChoices((cs) => [...cs, ''])}
          >
            إضافة خيار
          </ActionButton>
        </fieldset>

        <Field id={`${id}-exp`} label="الشرح (اختياري)">
          <textarea
            id={`${id}-exp`}
            className={`${inputCls} min-h-20 resize-y`}
            disabled={busy}
            dir="auto"
            maxLength={IMPORT_LIMITS.explanationMax}
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
          />
        </Field>

        {problems.length > 0 && (
          <ul role="alert" className="list-disc space-y-1 ps-5 text-sm text-red-600 dark:text-red-400">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap justify-end gap-3">
          <ActionButton variant="secondary" onClick={onClose} disabled={busy}>
            إلغاء
          </ActionButton>
          <ActionButton type="submit" variant="primary" disabled={busy}>
            {busy ? 'جارٍ الحفظ…' : 'حفظ السؤال'}
          </ActionButton>
        </div>
      </form>
    </Modal>
  );
}
