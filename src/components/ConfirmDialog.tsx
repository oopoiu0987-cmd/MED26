import type { ReactNode } from 'react';
import Modal from './Modal';
import { ActionButton } from './admin/ui';

interface Props {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Confirmation with a safe default: the cancel button has focus when the dialog opens. */
export default function ConfirmDialog({ title, message, confirmLabel, danger, busy, onConfirm, onCancel }: Props) {
  return (
    <Modal title={title} closeDisabled={busy} onClose={() => !busy && onCancel()}>
      <div className="space-y-6">
        <div className="text-sm leading-relaxed text-muted">{message}</div>
        <div className="flex flex-wrap justify-end gap-3">
          <ActionButton variant="secondary" onClick={onCancel} disabled={busy} data-modal-autofocus>
            إلغاء
          </ActionButton>
          <ActionButton variant={danger ? 'danger' : 'primary'} onClick={onConfirm} disabled={busy}>
            {busy ? 'جارٍ التنفيذ…' : confirmLabel}
          </ActionButton>
        </div>
      </div>
    </Modal>
  );
}
