import { Link, useParams } from 'react-router-dom';
import Breadcrumbs from '../../components/Breadcrumbs';
import PageHeader from '../../components/PageHeader';
import PdfPanel from '../../components/quiz/PdfPanel';
import { LoadingBlock, Notice } from '../../components/admin/ui';
import NotFoundPage from '../NotFoundPage';
import { getBank, getLesson } from '../../lib/catalog';
import { useAuth } from '../../lib/auth';
import { useLearning } from '../../lib/learning';
import { listPublicQuestions } from '../../lib/quiz';
import { useAsync } from '../../lib/useAsync';

interface ModeProps {
  to: string;
  title: string;
  description: string;
  disabled?: boolean;
  disabledLink?: string;
  disabledText?: string;
}

function ModeCard({ to, title, description, disabled, disabledLink, disabledText }: ModeProps) {
  const base = 'flex flex-col rounded-3xl border border-border bg-surface p-6 shadow-sm transition duration-300';
  if (disabled) {
    return (
      <div className={`${base} opacity-70`}>
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">{description}</p>
        {disabledLink && (
          <Link to={disabledLink} className="mt-4 text-sm font-medium text-accent hover:underline">
            {disabledText}
          </Link>
        )}
      </div>
    );
  }
  return (
    <Link to={to} className={`${base} hover:-translate-y-1 hover:border-accent/50 hover:shadow-xl hover:shadow-accent/10`}>
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">{description}</p>
      <span className="mt-6 text-sm font-medium text-accent">ابدأ ←</span>
    </Link>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-border bg-surface px-5 py-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
    </div>
  );
}

export default function BankPage() {
  const { bankId = '' } = useParams();
  const { user } = useAuth();
  const bank = useAsync(() => getBank(bankId), bankId);
  const questions = useAsync(() => listPublicQuestions(bankId), bankId);
  const learning = useLearning(bankId);
  const lesson = useAsync(
    () => (bank.data ? getLesson(bank.data.lessonId) : Promise.resolve(null)),
    bank.data?.lessonId ?? '',
  );

  if (!bank.loading && !bank.error && bank.data === null) return <NotFoundPage />;

  const b = bank.data;
  const ids = questions.data?.map((q) => q.id) ?? [];
  const total = ids.length;
  const answered = ids.filter((id) => learning.answers.has(id)).length;
  const correct = ids.filter((id) => learning.answers.get(id)?.isCorrect).length;

  return (
    <>
      <Breadcrumbs
        items={[
          { label: 'الرئيسية', to: '/' },
          { label: 'المواد', to: '/subjects' },
          { label: lesson.data?.title ?? '…', to: lesson.data ? `/subjects/${lesson.data.subjectId}/lessons/${lesson.data.id}` : undefined },
          { label: b?.title ?? '…' },
        ]}
      />

      {(bank.loading || questions.loading) && <LoadingBlock />}
      {bank.error && <Notice tone="error">تعذّر تحميل بنك الأسئلة.</Notice>}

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
          {total > 0 && (
            <p className="-mt-6 text-xs text-muted">
              {user
                ? 'تُحفظ نتائجك في حسابك على جميع أجهزتك.'
                : 'تُحفظ نتائجك في هذا المتصفح فقط. سجّل الدخول لحفظها في حسابك.'}
            </p>
          )}

          {total === 0 ? (
            <Notice tone="warning">لا توجد أسئلة في هذا البنك بعد.</Notice>
          ) : (
            <section aria-label="أنماط الاختبار" className="grid gap-4 sm:grid-cols-2">
              <ModeCard to={`/banks/${bankId}/study`} title="وضع الدراسة" description="أجب سؤالاً تلو الآخر، واحصل على التصحيح والشرح فوراً." />
              <ModeCard to={`/banks/${bankId}/exam`} title="وضع الامتحان" description="امتحان بمؤقت وتنقل بين الأسئلة، ثم تقرير كامل بالنتيجة والشرح." />
              <ModeCard to={`/banks/${bankId}/review`} title="المراجعة" description="أعد الأسئلة التي أخطأت فيها، وراجع الأسئلة التي حفظتها." />
              <ModeCard
                to={`/banks/${bankId}/deep-dive`}
                title="التعمّق"
                description="جميع الأسئلة مع إجاباتها وشروحها في عرض واحد للمراجعة المركزة."
                disabled={!user}
                disabledLink="/entry"
                disabledText="سجّل الدخول لاستخدام هذا الوضع"
              />
            </section>
          )}

          {b.pdfPath && <PdfPanel pdfPath={b.pdfPath} bankTitle={b.title} />}
        </div>
      )}
    </>
  );
}
