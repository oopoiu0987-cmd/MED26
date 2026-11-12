import { useParams } from 'react-router-dom';
import Breadcrumbs from '../components/Breadcrumbs';
import ContentCard from '../components/ContentCard';
import EmptyState from '../components/EmptyState';
import PageHeader from '../components/PageHeader';
import SkeletonList from '../components/SkeletonList';
import { getSubject, listLessons } from '../lib/catalog';
import { useAsync } from '../lib/useAsync';
import NotFoundPage from './NotFoundPage';

export default function SubjectPage() {
  const { subjectId = '' } = useParams();
  const subject = useAsync(() => getSubject(subjectId), subjectId);
  const lessons = useAsync(() => listLessons(subjectId), subjectId);

  if (!subject.loading && !subject.error && subject.data === null) return <NotFoundPage />;

  const title = subject.data?.title ?? '…';
  const crumbs = [{ label: 'الرئيسية', to: '/' }, { label: 'المواد', to: '/subjects' }, { label: title }];

  return (
    <>
      <Breadcrumbs items={crumbs} />
      <PageHeader title={title} description={subject.data?.description ?? 'دروس هذه المادة وبنوك أسئلتها.'} />

      {lessons.loading && <SkeletonList />}

      {lessons.error && (
        <EmptyState title="تعذّر تحميل الدروس" description="حدث خطأ أثناء تحميل المحتوى. حاول مرة أخرى لاحقاً." />
      )}

      {!lessons.loading && !lessons.error && lessons.data && lessons.data.length === 0 && (
        <EmptyState title="لا توجد دروس بعد" description="ستظهر الدروس هنا فور إضافتها إلى هذه المادة." />
      )}

      {!lessons.loading && !lessons.error && lessons.data && lessons.data.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {lessons.data.map((lesson, i) => (
            <ContentCard
              key={lesson.id}
              index={i}
              title={lesson.title}
              to={`/subjects/${subjectId}/lessons/${lesson.id}`}
            />
          ))}
        </div>
      )}
    </>
  );
}
