import { useParams } from 'react-router-dom';
import Breadcrumbs from '../components/Breadcrumbs';
import ContentCard from '../components/ContentCard';
import EmptyState from '../components/EmptyState';
import PageHeader from '../components/PageHeader';
import SkeletonList from '../components/SkeletonList';
import { ActionButton } from '../components/admin/ui';
import { getSubject, listLessons } from '../lib/catalog';
import { useAsync } from '../lib/useAsync';
import NotFoundPage from './NotFoundPage';

export default function SubjectPage() {
  const { subjectId = '' } = useParams();
  const subject = useAsync(() => getSubject(subjectId), subjectId);
  const lessons = useAsync(() => listLessons(subjectId), subjectId);
  const retry = () => { subject.reload(); lessons.reload(); };

  if (subject.loading || lessons.loading) return <SkeletonList />;
  if (subject.error || lessons.error) return <EmptyState title="تعذّر تحميل المادة ودروسها" description="تحقق من الاتصال وأعد المحاولة." action={<ActionButton onClick={retry}>إعادة المحاولة</ActionButton>} />;
  if (!subject.data) return <NotFoundPage />;

  const title = subject.data.title;
  return (
    <>
      <Breadcrumbs items={[{ label: 'الرئيسية', to: '/' }, { label: 'المواد', to: '/subjects' }, { label: title }]} />
      <PageHeader title={title} description={subject.data.description ?? 'دروس هذه المادة وبنوك أسئلتها.'} />
      {!lessons.data?.length ? (
        <EmptyState title="لا توجد دروس منشورة بعد" description="ستظهر الدروس هنا فور نشرها لهذه المادة." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {lessons.data.map((lesson, i) => <ContentCard key={lesson.id} index={i} title={lesson.title} to={`/subjects/${subjectId}/lessons/${lesson.id}`} />)}
        </div>
      )}
    </>
  );
}
