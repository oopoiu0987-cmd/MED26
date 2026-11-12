import Breadcrumbs from '../../components/Breadcrumbs';
import PageHeader from '../../components/PageHeader';
import ContentManager from '../../components/admin/ContentManager';
import { useAsync } from '../../lib/useAsync';
import {
  createSubject,
  deleteSubject,
  listAdminSubjects,
  moveItem,
  setSubjectPublished,
  updateSubject,
} from '../../lib/admin';

export default function SubjectsAdmin() {
  const list = useAsync(listAdminSubjects, 'admin-subjects');
  const subjects = list.data;

  return (
    <>
      <Breadcrumbs items={[{ label: 'الإدارة', to: '/admin' }, { label: 'المواد' }]} />
      <PageHeader title="المواد" description="أنشئ المواد ورتّبها وانشرها. المادة غير المنشورة لا تظهر للطلاب." />
      <ContentManager
        items={subjects?.map((s) => ({
          id: s.id,
          title: s.title,
          description: s.description,
          subtitle: s.description || 'بدون وصف',
          published: s.isPublished,
        }))}
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        onChanged={list.reload}
        noun="المادة"
        withDescription
        createLabel="إضافة مادة"
        emptyTitle="لا توجد مواد بعد"
        emptyText="أضف أول مادة لتبدأ بإنشاء الدروس وبنوك الأسئلة."
        deleteWarning="سيتم حذف جميع الدروس وبنوك الأسئلة والأسئلة التابعة لها، وملفات PDF المرتبطة بها."
        openLink={(id) => ({ to: `/admin/subjects/${id}`, label: 'الدروس' })}
        onCreate={createSubject}
        onUpdate={updateSubject}
        onDelete={deleteSubject}
        onPublish={setSubjectPublished}
        onMove={(index, dir) => moveItem('subjects', 'sort_order', (subjects ?? []).map((s) => s.id), index, dir)}
      />
    </>
  );
}
