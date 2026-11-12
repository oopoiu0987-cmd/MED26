import { useParams } from 'react-router-dom';
import Breadcrumbs from '../components/Breadcrumbs';
import ContentCard from '../components/ContentCard';
import EmptyState from '../components/EmptyState';
import PageHeader from '../components/PageHeader';
import SkeletonList from '../components/SkeletonList';
import { getLesson, getSubject, listBanks } from '../lib/catalog';
import { useAsync } from '../lib/useAsync';
import NotFoundPage from './NotFoundPage';

export default function LessonPage() {
  const { subjectId = '', lessonId = '' } = useParams();
  const subject = useAsync(() => getSubject(subjectId), subjectId);
  const lesson = useAsync(() => getLesson(lessonId), lessonId);
  const banks = useAsync(() => listBanks(lessonId), lessonId);

  if (!lesson.loading && !lesson.error && lesson.data === null) return <NotFoundPage />;

  const crumbs = [
    { label: 'الرئيسية', to: '/' },
    { label: 'المواد', to: '/subjects' },
    { label: subject.data?.title ?? '…', to: `/subjects/${subjectId}` },
    { label: lesson.data?.title ?? '…' },
  ];

  return (
    <>
      <Breadcrumbs items={crumbs} />
      <PageHeader title={lesson.data?.title ?? '…'} description="بنوك الأسئلة المرتبطة بهذا الدرس." />

      {banks.loading && <SkeletonList />}

      {banks.error && (
        <EmptyState title="تعذّر تحميل بنوك الأسئلة" description="حدث خطأ أثناء تحميل المحتوى. حاول مرة أخرى لاحقاً." />
      )}

      {!banks.loading && !banks.error && banks.data && banks.data.length === 0 && (
        <EmptyState title="لا توجد بنوك أسئلة بعد" description="ستظهر بنوك الأسئلة هنا فور نشرها من لوحة الإدارة." />
      )}

      {!banks.loading && !banks.error && banks.data && banks.data.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {banks.data.map((bank, i) => (
            <ContentCard
              key={bank.id}
              index={i}
              title={bank.title}
              meta={`${bank.questionCount} سؤال`}
              to={`/banks/${bank.id}`}
            >
              {bank.pdfPath && <span className="mt-4 w-fit rounded-lg border border-border px-2 py-1 text-xs text-muted" dir="ltr">PDF ↗</span>}
            </ContentCard>
          ))}
        </div>
      )}
    </>
  );
}
