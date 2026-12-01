import { useState } from 'react';
import Breadcrumbs from '../../components/Breadcrumbs';
import ConfirmDialog from '../../components/ConfirmDialog';
import PageHeader from '../../components/PageHeader';
import { ActionButton, LoadingBlock, Notice } from '../../components/admin/ui';
import { listProfiles, removeUserFromSite, setUserRole, type AdminProfile } from '../../lib/admin';
import { useAction } from '../../lib/useAction';
import { useAsync } from '../../lib/useAsync';

const ROLE_LABEL: Record<AdminProfile['role'], string> = {
  owner: 'المالك',
  admin: 'مشرف',
  student: 'طالب',
};

export default function TeamAdmin() {
  const list = useAsync(listProfiles, 'admin-team');
  const act = useAction();
  const [pending, setPending] = useState<{ profile: AdminProfile; role: 'admin' | 'student' } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AdminProfile | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const confirmChange = async () => {
    if (!pending) return;
    const { profile, role } = pending;
    const result = await act.run(() => setUserRole(profile.id, role));
    if (result === true) {
      setNotice(`تم تحديث دور ${profile.fullName || profile.email || 'المستخدم'}.`);
      setPending(null);
      list.reload();
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const profile = pendingDelete;
    const result = await act.run(() => removeUserFromSite(profile.id));
    if (result === true) {
      setNotice(`تم حذف ${profile.fullName || profile.email || 'المستخدم'} من الموقع.`);
      setPendingDelete(null);
      list.reload();
    }
  };

  return (
    <>
      <Breadcrumbs items={[{ label: 'الإدارة', to: '/admin' }, { label: 'الإداريون' }]} />
      <PageHeader
        title="الإداريون"
        description="امنح صلاحية المشرف لمستخدم، أو اسحبها منه. يمكن للمشرف إدارة المحتوى ولا يمكنه تغيير الأدوار."
      />

      <div className="space-y-4">
        {act.error && <Notice tone="error">{act.error}</Notice>}
        {notice && <Notice tone="success">{notice}</Notice>}
        {list.loading && <LoadingBlock />}
        {list.error && (
          <Notice tone="error">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>تعذّر تحميل المستخدمين.</span>
              <ActionButton size="sm" variant="secondary" onClick={list.reload}>
                إعادة المحاولة
              </ActionButton>
            </div>
          </Notice>
        )}

        {list.data && (
          <ul className="space-y-3">
            {list.data.map((p) => {
              const isOwner = p.role === 'owner';
              return (
                <li
                  key={p.id}
                  className="flex flex-col gap-3 rounded-3xl glass-panel p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{p.fullName || p.email || 'مستخدم'}</p>
                    {p.email && <p className="truncate text-sm text-muted" dir="ltr">{p.email}</p>}
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-3">
                    {isOwner ? (
                      <span className="text-sm font-medium text-gold">{ROLE_LABEL.owner}</span>
                    ) : (
                      <>
                        <select
                          aria-label={`دور ${p.fullName || p.email || 'المستخدم'}`}
                          value={p.role}
                          disabled={act.busy}
                          onChange={(e) =>
                            setPending({ profile: p, role: e.target.value as 'admin' | 'student' })
                          }
                          className="rounded-full border border-border bg-bg px-4 py-2 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                        >
                          <option value="student">{ROLE_LABEL.student}</option>
                          <option value="admin">{ROLE_LABEL.admin}</option>
                        </select>
                        <ActionButton
                          size="sm"
                          variant="danger"
                          disabled={act.busy}
                          onClick={() => setPendingDelete(p)}
                        >
                          حذف من الموقع
                        </ActionButton>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {pending && (
        <ConfirmDialog
          title="تغيير الدور؟"
          message={`سيحصل ${pending.profile.fullName || pending.profile.email || 'المستخدم'} على دور «${
            ROLE_LABEL[pending.role]
          }» فوراً. ${pending.role === 'admin' ? 'سيتمكن من إدارة المحتوى.' : 'ستُسحب منه صلاحيات الإدارة.'}`}
          confirmLabel="تأكيد التغيير"
          busy={act.busy}
          onConfirm={confirmChange}
          onCancel={() => setPending(null)}
        />
      )}

      {pendingDelete && (
        <ConfirmDialog
          title="حذف المستخدم من الموقع؟"
          message={`سيتم حذف ${pendingDelete.fullName || pendingDelete.email || 'هذا المستخدم'} من موقع MED26 وسحب وصوله وحذف تقدمه وبياناته داخل الموقع. لن يُحذف حساب Google نفسه، لكن لن يعود له وصول إلى الموقع تلقائيًا.`}
          confirmLabel="حذف من الموقع"
          danger
          busy={act.busy}
          onConfirm={confirmDelete}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </>
  );
}
