import { Link, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import ConfirmDialog from '../ConfirmDialog';
import EmptyState from '../EmptyState';
import { useAction } from '../../lib/useAction';
import type { TitleValues, WriteResult } from '../../lib/admin';
import type { Direction } from '../../lib/ordering';
import TitleModal from './TitleModal';
import { ActionButton, LoadingBlock, Notice, StatusPill } from './ui';

export interface ManagedItem {
  id: string;
  title: string;
  description: string;
  subtitle: string;
  published: boolean;
}

interface Props {
  items: ManagedItem[] | undefined;
  loading: boolean;
  error: Error | null;
  onRetry: () => void;
  /** Called after every successful write so the page can reload its data. */
  onChanged: () => void;
  noun: string;
  withDescription: boolean;
  createLabel: string;
  emptyTitle: string;
  emptyText: string;
  deleteWarning: string;
  openLink?: (id: string) => { to: string; label: string };
  onCreate: (v: TitleValues) => Promise<void>;
  onUpdate: (id: string, v: TitleValues) => Promise<void>;
  onDelete: (id: string) => Promise<WriteResult>;
  onPublish: (id: string, published: boolean) => Promise<void>;
  onMove: (index: number, direction: Direction) => Promise<void>;
}

type Editing = { mode: 'create' } | { mode: 'edit'; item: ManagedItem } | null;

export default function ContentManager(props: Props) {
  const { items, loading, error, onRetry, onChanged, noun, withDescription } = props;
  const act = useAction();
  const [editing, setEditing] = useState<Editing>(null);
  const [toDelete, setToDelete] = useState<ManagedItem | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const location = useLocation();
  useEffect(() => {
    setEditing(null); setToDelete(null); setWarning(null); setSuccess(null);
  }, [location.pathname]);

  const perform = async (task: () => Promise<WriteResult | void>, message?: string): Promise<boolean> => {
    setWarning(null);
    setSuccess(null);
    const result = await act.run(async () => (await task()) ?? { orphanedPdfs: [] });
    if (!result) return false;
    if (result.orphanedPdfs.length > 0 || (result.orphanedImages?.length ?? 0) > 0) {
      setWarning('تم الحذف، لكن تعذّر تنظيف بعض ملفات PDF أو صور الأسئلة. يمكن حذفها لاحقاً من لوحة التخزين.');
    } else if (message) {
      setSuccess(message);
    }
    onChanged();
    return true;
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    const id = toDelete.id;
    const ok = await perform(() => props.onDelete(id), `تم حذف ${noun}.`);
    if (ok) setToDelete(null);
  };

  const count = items?.length ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-muted">{loading ? '' : `العدد: ${count}`}</p>
        <ActionButton variant="primary" disabled={act.busy} onClick={() => setEditing({ mode: 'create' })}>
          {props.createLabel}
        </ActionButton>
      </div>

      {act.error && <Notice tone="error">{act.error}</Notice>}
      {warning && <Notice tone="warning">{warning}</Notice>}
      {success && <Notice tone="success">{success}</Notice>}

      {loading && <LoadingBlock />}

      {error && (
        <Notice tone="error">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>تعذّر تحميل البيانات.</span>
            <ActionButton size="sm" variant="secondary" onClick={onRetry}>
              إعادة المحاولة
            </ActionButton>
          </div>
        </Notice>
      )}

      {!loading && !error && items && items.length === 0 && (
        <EmptyState title={props.emptyTitle} description={props.emptyText} />
      )}

      {!loading && !error && items && items.length > 0 && (
        <ul className="space-y-3">
          {items.map((item, index) => {
            const link = props.openLink?.(item.id);
            return (
              <li
                key={item.id}
                className="flex flex-col gap-4 rounded-3xl glass-panel p-5 shadow-sm animate-fade-up sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-3">
                    <h3 className="min-w-0 truncate font-semibold">{item.title}</h3>
                    <StatusPill published={item.published} />
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-muted">{item.subtitle}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <ActionButton
                    size="sm"
                    variant="ghost"
                    aria-label={`تحريك ${item.title} لأعلى`}
                    disabled={act.busy || index === 0}
                    onClick={() => perform(() => props.onMove(index, -1))}
                  >
                    ↑
                  </ActionButton>
                  <ActionButton
                    size="sm"
                    variant="ghost"
                    aria-label={`تحريك ${item.title} لأسفل`}
                    disabled={act.busy || index === items.length - 1}
                    onClick={() => perform(() => props.onMove(index, 1))}
                  >
                    ↓
                  </ActionButton>
                  {link && (
                    <Link
                      to={link.to}
                      className="rounded-full border border-border px-4 py-2 text-xs font-semibold transition hover:border-accent/60 hover:text-accent"
                    >
                      {link.label}
                    </Link>
                  )}
                  <ActionButton size="sm" variant="secondary" disabled={act.busy} onClick={() => setEditing({ mode: 'edit', item })}>
                    تعديل
                  </ActionButton>
                  <ActionButton
                    size="sm"
                    variant="secondary"
                    disabled={act.busy}
                    onClick={() => perform(() => props.onPublish(item.id, !item.published))}
                  >
                    {item.published ? 'إلغاء النشر' : 'نشر'}
                  </ActionButton>
                  <ActionButton size="sm" variant="danger" disabled={act.busy} onClick={() => setToDelete(item)}>
                    حذف
                  </ActionButton>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {editing && (
        <TitleModal
          heading={editing.mode === 'create' ? props.createLabel : `تعديل ${noun}`}
          initial={
            editing.mode === 'edit'
              ? { title: editing.item.title, description: editing.item.description }
              : undefined
          }
          withDescription={withDescription}
          onClose={() => setEditing(null)}
          onSave={async (v) => {
            if (editing.mode === 'create') await props.onCreate(v);
            else await props.onUpdate(editing.item.id, v);
            onChanged();
          }}
        />
      )}

      {toDelete && (
        <ConfirmDialog
          title={`حذف ${noun}؟`}
          message={
            <>
              سيتم حذف «{toDelete.title}» نهائياً. {props.deleteWarning} لا يمكن التراجع عن هذا الإجراء.
            </>
          }
          confirmLabel="حذف نهائياً"
          danger
          busy={act.busy}
          onConfirm={confirmDelete}
          onCancel={() => setToDelete(null)}
        />
      )}
    </div>
  );
}
