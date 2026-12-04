import { useId, useState, type FormEvent } from 'react';
import Modal from '../Modal';
import { describeError } from '../../lib/errors';
import { ActionButton, Field, inputCls } from './ui';
import type { TitleValues } from '../../lib/admin';

interface Props {
  heading: string;
  initial?: TitleValues;
  withDescription: boolean;
  /** Throws on failure; the modal shows the error and stays open. */
  onSave: (v: TitleValues) => Promise<void>;
  onClose: () => void;
}

export default function TitleModal({ heading, initial, withDescription, onSave, onClose }: Props) {
  const id = useId();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const t = title.trim();
    if (!t) return setFieldError('العنوان مطلوب.');
    if (t.length > 200) return setFieldError('العنوان يتجاوز 200 حرف.');
    if (description.length > 2000) return setFormError('الوصف يتجاوز 2000 حرف.');
    setFieldError(null);
    setFormError(null);
    setBusy(true);
    try {
      await onSave({ title: t, description: description.trim() });
      onClose();
    } catch (err) {
      console.error(err);
      setFormError(describeError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={heading} onClose={() => !busy && onClose()}>
      <form onSubmit={submit} className="space-y-5" noValidate>
        <Field id={`${id}-title`} label="العنوان" error={fieldError}>
          <input
            id={`${id}-title`}
            className={inputCls}
            value={title}
            maxLength={200}
            disabled={busy}
            onChange={(e) => setTitle(e.target.value)}
            autoFocus
          />
        </Field>
        {withDescription && (
          <Field id={`${id}-desc`} label="الوصف (اختياري)">
            <textarea
              id={`${id}-desc`}
              className={`${inputCls} min-h-24 resize-y`}
              maxLength={2000}
              disabled={busy}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
        )}
        {formError && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {formError}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-3">
          <ActionButton variant="secondary" onClick={onClose} disabled={busy}>
            إلغاء
          </ActionButton>
          <ActionButton type="submit" variant="primary" disabled={busy}>
            {busy ? 'جارٍ الحفظ…' : 'حفظ'}
          </ActionButton>
        </div>
      </form>
    </Modal>
  );
}
