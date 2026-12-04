import { type ReactNode, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Breadcrumbs from '../../components/Breadcrumbs';
import ConfirmDialog from '../../components/ConfirmDialog';
import PageHeader from '../../components/PageHeader';
import ExamHistory from '../../components/quiz/ExamHistory';
import ProgressBar from '../../components/quiz/ProgressBar';
import MedicalIcon from '../../components/MedicalIcon';
import PdfPanel from '../../components/quiz/PdfPanel';
import { ActionButton, LoadingBlock, Notice } from '../../components/admin/ui';
import NotFoundPage from '../NotFoundPage';
import { getBank, getLesson } from '../../lib/catalog';
import { useAuth } from '../../lib/auth';
import { loadGuestExam } from '../../lib/guestExam';
import { useLearning } from '../../lib/learning';
import { examStatus, listPublicQuestions } from '../../lib/quiz';
import { needsRestartConfirmation } from '../../lib/sessionRules';
import { useAsync } from '../../lib/useAsync';

interface Action {
  label: string;
  to: string;
  primary?: boolean;
  /** Shown before navigating when restarting would discard unfinished work. */
  confirm?: { title: string; message: string };
}

interface ModeProps {
  title: string;
  description: string;
  icon: 'pulse' | 'brain' | 'book';
  actions: Action[];
  footer?: ReactNode;
  disabledLink?: string;
  disabledText?: string;
  onAction: (action: Action) => void;
}

function ModeCard({ title, description, icon, actions, footer, disabledLink, disabledText, onAction }: ModeProps) {
  const base = 'flex flex-col rounded-3xl glass-panel p-6 shadow-sm';
  const disabled = Boolean(disabledLink);
  return (
    <article className={`${base} ${disabled ? 'opacity-70' : ''}`}>
      <span className="mb-5 w-fit rounded-2xl border border-accent/20 bg-accent/10 p-3 text-accent">
        <MedicalIcon kind={icon} />
      </span>
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">{description}</p>
      {footer && <div className="mt-4 text-xs text-muted">{footer}</div>}
      {disabled ? (
        <Link to={disabledLink!} className="mt-6 text-sm font-medium text-accent hover:underline">
          {disabledText}
        </Link>
      ) : (
        <div className="mt-6 flex flex-wrap gap-2">
          {actions.map((a) =>
            a.confirm ? (
              <ActionButton
                key={a.label}
                size="sm"
                variant={a.primary ? 'primary' : 'secondary'}
                onClick={() => onAction(a)}
              >
                {a.label}
              </ActionButton>
            ) : (
              <Link
                key={a.label}
                to={a.to}
                className={`inline-flex items-center justify-center rounded-full px-4 py-2 text-xs font-semibold transition ${
                  a.primary
                    ? 'bg-accent text-accent-fg shadow-md shadow-accent/20 hover:-translate-y-0.5'
                    : 'border border-border hover:border-accent/60 hover:text-accent'
                }`}
              >
                {a.label}
              </Link>
            ),
          )}
        </div>
      )}
    </article>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl glass-panel px-5 py-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
    </div>
  );
}

export default function BankPage() {
  const { bankId = '' } = useParams();
  const navigate = useNavigate();
  const { user, ready } = useAuth();
  const [pending, setPending] = useState<Action | null>(null);
  const bank = useAsync(() => getBank(bankId), bankId);
  const questions = useAsync(() => listPublicQuestions(bankId), bankId);
  const learning = useLearning(bankId);
  const lesson = useAsync(
    () => (bank.data ? getLesson(bank.data.lessonId) : Promise.resolve(null)),
    bank.data?.lessonId ?? '',
  );
  // Open exam: signed-in students from the server; guests from this browser's draft.
  const status = useAsync(
    () => (user ? examStatus(bankId) : Promise.resolve(null)),
    `${bankId}|${ready}|${user?.id ?? 'guest'}`,
  );

  if (!bank.loading && !bank.error && bank.data === null) return <NotFoundPage />;

  const b = bank.data;
  const ids = questions.data?.map((q) => q.id) ?? [];
  const total = ids.length;
  const answered = ids.filter((id) => learning.answers.has(id)).length;
  const correct = ids.filter((id) => learning.answers.get(id)?.isCorrect).length;
  const examOpen = user ? Boolean(status.data?.open) : Boolean(loadGuestExam(bankId));
  const stats = status.data?.stats;
  const latest = stats?.latest ? `${stats.latest.score}/${stats.latest.total}` : '—';
  const best = stats?.best ? `${stats.best.score}/${stats.best.total}` : '—';

  const runAction = (a: Action) => {
    if (a.confirm) setPending(a);
    else navigate(a.to);
  };

  const studyUnfinished = needsRestartConfirmation({ answered, total, examOpen: false });

  return (
    <>
      <Breadcrumbs
        items={[
          { label: 'الرئيسية', to: '/' },
          { label: 'المواد', to: '/subjects' },
          {
            label: lesson.data?.title ?? '…',
            to: lesson.data ? `/subjects/${lesson.data.subjectId}/lessons/${lesson.data.id}` : undefined,
          },
          { label: b?.title ?? '…' },
        ]}
      />

      {(bank.loading || questions.loading) && <LoadingBlock />}
      {bank.error && <Notice tone="error">تعذّر تحميل بنك الأسئلة.</Notice>}
      {questions.error && <Notice tone="error">تعذّر تحميل الأسئلة. <ActionButton size="sm" onClick={questions.reload}>إعادة المحاولة</ActionButton></Notice>}
      {learning.error && <Notice tone="error">{learning.error}</Notice>}
      {status.error && <Notice tone="warning">تعذّر تحميل حالة الامتحان؛ افتحه لاستئناف المحاولة المحفوظة.</Notice>}

      {b && (
        <div className="space-y-10">
          <PageHeader title={b.title} description={b.description ?? `${total} سؤالاً`} />

          {total > 0 && (
            <section aria-label="ملخص التقدم" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="الأسئلة" value={total} />
              <Stat label="المُجابة" value={answered} />
              <Stat label="الصحيحة" value={correct} />
              <Stat label="الأخطاء" value={answered - correct} />
            </section>
          )}
          {total > 0 && !learning.loading && (
            <div className="glass-panel rounded-2xl p-5">
              <ProgressBar value={answered} max={total} label="تقدّمك في البنك" />
            </div>
          )}
          {total > 0 && (
            <p className="-mt-6 text-xs text-muted">
              {user
                ? 'تُحفظ نتائجك في حسابك على جميع أجهزتك. إعادة البدء لا تحذف تقدمك أو إحصاءاتك.'
                : 'تُحفظ نتائجك في هذا المتصفح فقط. سجّل الدخول لحفظها في حسابك.'}
            </p>
          )}

          {!questions.loading && !questions.error && total === 0 ? (
            <Notice tone="warning">لا توجد أسئلة في هذا البنك بعد.</Notice>
          ) : total > 0 ? (
            <section aria-label="أنماط الاختبار" className="grid gap-4 sm:grid-cols-2">
              <ModeCard
                title="وضع الدراسة"
                icon="book"
                description="أجب سؤالاً تلو الآخر، واحصل على التصحيح والشرح فوراً."
                footer={`${answered} من ${total} مُجابة`}
                onAction={runAction}
                actions={[
                  { label: 'متابعة التقدم', to: `/banks/${bankId}/study`, primary: true },
                  {
                    label: 'إعادة التدريب',
                    to: `/banks/${bankId}/study?restart=1`,
                    confirm: studyUnfinished
                      ? {
                          title: 'بدء التدريب من جديد؟',
                          message: 'ستبدأ جولة تدريب جديدة دون إجابات معروضة مسبقاً. لن يُحذف تقدمك أو إحصاءاتك أو العلامات المحفوظة؛ إجابات الجولة الجديدة تحدّث تقدمك كالمعتاد.',
                        }
                      : undefined,
                  },
                ]}
              />
              <ModeCard
                title="وضع الامتحان"
                icon="pulse"
                description="امتحان بمؤقت وتنقل بين الأسئلة، ثم تقرير كامل بالنتيجة والشرح."
                footer={
                  user && stats ? (
                    <>
                      المحاولات: {stats.attempt_count} · آخر نتيجة: {latest} · أفضل نتيجة: {best}
                    </>
                  ) : undefined
                }
                onAction={runAction}
                actions={
                  examOpen
                    ? [
                        { label: 'متابعة التقدم', to: `/banks/${bankId}/exam`, primary: true },
                        {
                          label: 'البدء من جديد',
                          to: `/banks/${bankId}/exam?restart=1`,
                          confirm: {
                            title: 'بدء الامتحان من جديد؟',
                            message:
                              user ? 'الامتحان المفتوح سيُغلق وتُحفظ إجاباته في السجل، ثم يبدأ امتحان جديد بمؤقت جديد.' : 'ستُستبدل مسودة الامتحان وإجاباتها في هذا المتصفح بامتحان جديد. لن يُحذف تقدم الدراسة أو الأسئلة المحفوظة.',
                          },
                        },
                      ]
                    : [
                        { label: 'بدء الامتحان', to: `/banks/${bankId}/exam`, primary: true },
                        ...(stats && stats.attempt_count > 0
                          ? [{ label: 'إعادة الاختبار', to: `/banks/${bankId}/exam?restart=1` }]
                          : []),
                      ]
                }
              />
              <ModeCard
                title="المراجعة"
                icon="brain"
                description="أعد الأسئلة التي أخطأت فيها، وراجع الأسئلة التي حفظتها."
                onAction={runAction}
                actions={[
                  { label: 'متابعة المراجعة', to: `/banks/${bankId}/review`, primary: true },
                  { label: 'إعادة المراجعة', to: `/banks/${bankId}/review?restart=1` },
                ]}
              />
              <ModeCard
                title="التعمّق"
                icon="brain"
                description="جميع الأسئلة مع إجاباتها وشروحها في عرض واحد للمراجعة المركزة."
                onAction={runAction}
                disabledLink={user ? undefined : '/entry'}
                disabledText="سجّل الدخول لاستخدام هذا الوضع"
                actions={[
                  { label: 'فتح التعمّق', to: `/banks/${bankId}/deep-dive`, primary: true },
                  { label: 'البدء من جديد', to: `/banks/${bankId}/deep-dive?restart=1` },
                ]}
              />
            </section>
          ) : null}

          {user && total > 0 && (
            <section aria-labelledby="exam-history-heading" className="space-y-4">
              <h2 id="exam-history-heading" className="text-lg font-semibold">
                سجل الامتحانات
              </h2>
              <ExamHistory bankId={bankId} />
            </section>
          )}

          {b.pdfPath && <PdfPanel pdfPath={b.pdfPath} bankTitle={b.title} />}
        </div>
      )}

      {pending?.confirm && (
        <ConfirmDialog
          title={pending.confirm.title}
          message={pending.confirm.message}
          confirmLabel="نعم، ابدأ من جديد"
          danger
          onConfirm={() => {
            const to = pending.to;
            setPending(null);
            navigate(to);
          }}
          onCancel={() => setPending(null)}
        />
      )}
    </>
  );
}
