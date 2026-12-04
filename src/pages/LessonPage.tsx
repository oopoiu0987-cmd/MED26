import { useParams } from 'react-router-dom';
import Breadcrumbs from '../components/Breadcrumbs';
import ContentCard from '../components/ContentCard';
import EmptyState from '../components/EmptyState';
import PageHeader from '../components/PageHeader';
import SkeletonList from '../components/SkeletonList';
import { ActionButton } from '../components/admin/ui';
import { getLesson, getSubject, listBanks } from '../lib/catalog';
import { useAsync } from '../lib/useAsync';
import NotFoundPage from './NotFoundPage';

export default function LessonPage() {
  const { subjectId = '', lessonId = '' } = useParams();
  const subject = useAsync(() => getSubject(subjectId), subjectId);
  const lesson = useAsync(() => getLesson(lessonId), lessonId);
  const banks = useAsync(() => listBanks(lessonId), lessonId);
  const retry = () => { subject.reload(); lesson.reload(); banks.reload(); };

  if (subject.loading || lesson.loading || banks.loading) return <SkeletonList />;
  if (subject.error || lesson.error || banks.error) return <EmptyState title="تعذّر تحميل الدرس وبنوكه" description="تحقق من الاتصال وأعد المحاولة." action={<ActionButton onClick={retry}>إعادة المحاولة</ActionButton>} />;
  // A valid lesson UUID under a different subject must not produce a false breadcrumb/context.
  if (!subject.data || !lesson.data || lesson.data.subjectId !== subjectId) return <NotFoundPage />;

  const crumbs = [
    { label: 'الرئيسية', to: '/' },
    { label: 'المواد', to: '/subjects' },
    { label: subject.data.title, to: `/subjects/${subjectId}` },
    { label: lesson.data.title },
  ];
  return (
    <>
      <Breadcrumbs items={crumbs} />
      <PageHeader title={lesson.data.title} description="بنوك الأسئلة المرتبطة بهذا الدرس." />
      {!banks.data?.length ? (
        <EmptyState title="لا توجد بنوك أسئلة منشورة بعد" description="ستظهر بنوك الأسئلة هنا فور نشرها من لوحة الإدارة." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {banks.data.map((bank, i) => (
            <ContentCard key={bank.id} index={i} title={bank.title} meta={`${bank.questionCount} سؤال`} to={`/banks/${bank.id}`}>
              {bank.pdfPath && <span className="mt-4 w-fit rounded-lg border border-border px-2 py-1 text-xs text-muted" dir="ltr">PDF ↗</span>}
            </ContentCard>
          ))}
        </div>
      )}
    </>
  );
}
