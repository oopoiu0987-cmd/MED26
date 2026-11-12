import { useParams } from 'react-router-dom';
import Breadcrumbs from '../../components/Breadcrumbs';
import PageHeader from '../../components/PageHeader';
import ContentManager from '../../components/admin/ContentManager';
import NotFoundPage from '../NotFoundPage';
import { getLesson, getSubject } from '../../lib/catalog';
import { useAsync } from '../../lib/useAsync';
import {
  createBank,
  deleteBank,
  listAdminBanks,
  moveItem,
  setBankPublished,
  updateBank,
} from '../../lib/admin';

export default function BanksAdmin() {
  const { lessonId = '' } = useParams();
  const lesson = useAsync(() => getLesson(lessonId), lessonId);
  const subject = useAsync(
    () => (lesson.data ? getSubject(lesson.data.subjectId) : Promise.resolve(null)),
    lesson.data?.subjectId ?? '',
  );
  const banks = useAsync(() => listAdminBanks(lessonId), lessonId);

  if (!lesson.loading && !lesson.error && lesson.data === null) return <NotFoundPage />;

  return (
    <>
      <Breadcrumbs
        items={[
          { label: 'الإدارة', to: '/admin' },
          { label: 'المواد', to: '/admin/subjects' },
          { label: subject.data?.title ?? '…', to: subject.data ? `/admin/subjects/${subject.data.id}` : undefined },
          { label: lesson.data?.title ?? '…' },
        ]}
      />
      <PageHeader
        title={lesson.data?.title ?? '…'}
        description="بنوك الأسئلة لهذا الدرس. يمكن أن يحتوي الدرس على أكثر من بنك."
      />
      <ContentManager
        items={banks.data?.map((b) => ({
          id: b.id,
          title: b.title,
          description: b.description,
          subtitle: `${b.questionCount} سؤال · ${b.pdfPath ? 'ملف PDF مرفق' : 'بدون ملف PDF'}`,
          published: b.isPublished,
        }))}
        loading={banks.loading}
        error={banks.error}
        onRetry={banks.reload}
        onChanged={banks.reload}
        noun="البنك"
        withDescription
        createLabel="إضافة بنك أسئلة"
        emptyTitle="لا توجد بنوك أسئلة بعد"
        emptyText="أنشئ بنكاً ثم أضف إليه أسئلة أو ارفع ملف PDF أو استورد JSON."
        deleteWarning="سيتم حذف جميع أسئلة هذا البنك، وتقدم الطلاب وإشاراتهم المرجعية المرتبطة بها، وملف PDF المرفق."
        openLink={(id) => ({ to: `/admin/banks/${id}`, label: 'تحرير' })}
        onCreate={(v) => createBank(lessonId, v)}
        onUpdate={(id, v) => updateBank(id, v)}
        onDelete={deleteBank}
        onPublish={setBankPublished}
        onMove={(index, dir) => moveItem('question_banks', 'sort_order', (banks.data ?? []).map((b) => b.id), index, dir)}
      />
    </>
  );
}
