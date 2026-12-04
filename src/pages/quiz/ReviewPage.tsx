import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import Breadcrumbs from '../../components/Breadcrumbs';
import PageHeader from '../../components/PageHeader';
import QuestionRunner from '../../components/quiz/QuestionRunner';
import { LoadingBlock, Notice } from '../../components/admin/ui';
import { getBank } from '../../lib/catalog';
import { useLearning } from '../../lib/learning';
import { listPublicQuestions, type PublicQuestion } from '../../lib/quiz';
import { useAsync } from '../../lib/useAsync';
import { useRestartParam } from '../../lib/useRestartParam';
import { useAuth } from '../../lib/auth';

type Tab = 'wrong' | 'saved';

interface Snapshot {
  tab: Tab;
  list: PublicQuestion[];
}

/**
 * Review: questions answered wrongly, or bookmarked. The list is taken once per tab,
 * so answering a question correctly does not remove it from the session mid-review.
 */
export default function ReviewPage() {
  const { bankId = '' } = useParams();
  const { user } = useAuth();
  return <ReviewSessionPage key={`${bankId}|${user?.id ?? 'guest'}`} />;
}

function ReviewSessionPage() {
  const { bankId = '' } = useParams();
  const bank = useAsync(() => getBank(bankId), bankId);
  const questions = useAsync(() => listPublicQuestions(bankId), bankId);
  const learning = useLearning(bankId);
  const [tab, setTab] = useState<Tab>('wrong');
  const freshStart = useRestartParam();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  useEffect(() => {
    if (!questions.data || learning.loading) return;
    if (snapshot && snapshot.tab === tab) return;
    const list = questions.data.filter((q) =>
      tab === 'wrong' ? learning.answers.get(q.id)?.isCorrect === false : learning.bookmarks.has(q.id),
    );
    setSnapshot({ tab, list });
  }, [tab, questions.data, learning.loading, learning.answers, learning.bookmarks, snapshot]);

  const tabClass = (t: Tab) =>
    `rounded-full border px-5 py-2 text-sm font-medium transition ${
      tab === t ? 'border-accent/50 bg-accent/10 text-accent' : 'border-border text-muted hover:text-fg'
    }`;

  return (
    <>
      <Breadcrumbs
        items={[
          { label: 'الرئيسية', to: '/' },
          { label: bank.data?.title ?? '…', to: `/banks/${bankId}` },
          { label: 'المراجعة' },
        ]}
      />
      <PageHeader title="المراجعة" description="راجع الأسئلة التي أخطأت فيها، أو الأسئلة التي حفظتها." />

      <div role="group" aria-label="نوع المراجعة" className="mb-8 flex flex-wrap gap-2">
        <button type="button" aria-pressed={tab === 'wrong'} className={tabClass('wrong')} onClick={() => setTab('wrong')}>
          الأخطاء
        </button>
        <button type="button" aria-pressed={tab === 'saved'} className={tabClass('saved')} onClick={() => setTab('saved')}>
          المحفوظة
        </button>
      </div>

      {(questions.loading || learning.loading || !snapshot || snapshot.tab !== tab) && !questions.error && <LoadingBlock />}
      {questions.error && <Notice tone="error">تعذّر تحميل الأسئلة.</Notice>}
      {learning.error && <Notice tone="error">{learning.error}</Notice>}

      {snapshot && snapshot.tab === tab && !learning.loading && (
        <QuestionRunner
          key={tab}
          questions={snapshot.list}
          learning={learning}
          startAtFirstUnanswered={false}
          freshStart={freshStart}
          restartLabel="إعادة المراجعة"
          emptyTitle={tab === 'wrong' ? 'لا توجد أخطاء للمراجعة' : 'لا توجد أسئلة محفوظة'}
          emptyText={
            tab === 'wrong'
              ? 'ستظهر هنا الأسئلة التي أجبت عنها بشكل خاطئ.'
              : 'احفظ أسئلة من وضع الدراسة أو الامتحان لتجدها هنا.'
          }
        />
      )}
    </>
  );
}
