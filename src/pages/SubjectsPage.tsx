import { Link } from 'react-router-dom';
import ContentCard from '../components/ContentCard';
import EmptyState from '../components/EmptyState';
import PageHeader from '../components/PageHeader';
import SkeletonList from '../components/SkeletonList';
import { ActionButton } from '../components/admin/ui';
import { listSubjects } from '../lib/catalog';
import { useAsync } from '../lib/useAsync';

export default function SubjectsPage() {
  const { data, loading, error, reload } = useAsync(listSubjects, 'subjects');

  return (
    <>
      <p className="eyebrow mb-4">مكتبتك الدراسية</p>
      <PageHeader title="مساحتك للتعلّم" description="اختر مادة للاطلاع على دروسها وبنوك أسئلتها. هذه القائمة تعرض جميع المواد المنشورة؛ اختيار السنة أو المديول لا يرشّحها تلقائيًا." />

      {loading && <SkeletonList />}

      {error && (
        <EmptyState title="تعذّر تحميل المواد" description="تحقق من الاتصال وأعد المحاولة." action={<ActionButton onClick={reload}>إعادة المحاولة</ActionButton>} />
      )}

      {!loading && !error && data && data.length === 0 && (
        <EmptyState
          title="لا توجد مواد منشورة بعد"
          description="ستظهر المواد هنا فور نشرها من لوحة الإدارة."
          action={
            <Link to="/" className="text-sm font-medium text-accent hover:underline">
              العودة إلى الصفحة الرئيسية
            </Link>
          }
        />
      )}

      {!loading && !error && data && data.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((subject, i) => (
            <ContentCard
              medicalIcon
              key={subject.id}
              index={i}
              title={subject.title}
              description={subject.description}
              to={`/subjects/${subject.id}`}
            />
          ))}
        </div>
      )}
    </>
  );
}
