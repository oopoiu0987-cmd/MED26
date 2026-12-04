import { useParams } from 'react-router-dom';
import Breadcrumbs from '../../components/Breadcrumbs';
import PageHeader from '../../components/PageHeader';
import QuestionRunner from '../../components/quiz/QuestionRunner';
import { LoadingBlock, Notice } from '../../components/admin/ui';
import NotFoundPage from '../NotFoundPage';
import { getBank } from '../../lib/catalog';
import { useLearning } from '../../lib/learning';
import { useRestartParam } from '../../lib/useRestartParam';
import { listPublicQuestions } from '../../lib/quiz';
import { useAsync } from '../../lib/useAsync';
import { useAuth } from '../../lib/auth';

export default function StudyPage() {
  const { bankId = '' } = useParams();
  const { user } = useAuth();
  return <StudySessionPage key={`${bankId}|${user?.id ?? 'guest'}`} />;
}

function StudySessionPage() {
  const { bankId = '' } = useParams();
  const bank = useAsync(() => getBank(bankId), bankId);
  const questions = useAsync(() => listPublicQuestions(bankId), bankId);
  const learning = useLearning(bankId);
  const freshStart = useRestartParam();

  if (!bank.loading && !bank.error && bank.data === null) return <NotFoundPage />;

  const title = bank.data?.title ?? '…';
  return (
    <>
      <Breadcrumbs
        items={[
          { label: 'الرئيسية', to: '/' },
          { label: title, to: `/banks/${bankId}` },
          { label: 'الدراسة' },
        ]}
      />
      <PageHeader title="وضع الدراسة" description="اختر إجابة لتعرف النتيجة والشرح فوراً." />

      {(questions.loading || learning.loading) && <LoadingBlock />}
      {questions.error && <Notice tone="error">تعذّر تحميل الأسئلة.</Notice>}
      {learning.error && <Notice tone="error">{learning.error}</Notice>}

      {questions.data && !learning.loading && (
        <QuestionRunner
          questions={questions.data}
          learning={learning}
          emptyTitle="لا توجد أسئلة بعد"
          emptyText="ستظهر الأسئلة هنا عند إضافتها إلى البنك."
          freshStart={freshStart}
          restartLabel="إعادة التدريب"
          openExamLink={`/banks/${bankId}/exam`}
        />
      )}
    </>
  );
}
