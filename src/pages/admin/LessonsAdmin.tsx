import { useParams } from 'react-router-dom';
import Breadcrumbs from '../../components/Breadcrumbs';
import PageHeader from '../../components/PageHeader';
import ContentManager from '../../components/admin/ContentManager';
import NotFoundPage from '../NotFoundPage';
import { getSubject } from '../../lib/catalog';
import { useAsync } from '../../lib/useAsync';
import {
  createLesson,
  deleteLesson,
  listAdminLessons,
  moveItem,
  setLessonPublished,
  updateLesson,
} from '../../lib/admin';

export default function LessonsAdmin() {
  const { subjectId = '' } = useParams();
  const subject = useAsync(() => getSubject(subjectId), subjectId);
  const lessons = useAsync(() => listAdminLessons(subjectId), subjectId);

  if (!subject.loading && !subject.error && subject.data === null) return <NotFoundPage />;

  return (
    <>
      <Breadcrumbs
        items={[
          { label: 'الإدارة', to: '/admin' },
          { label: 'المواد', to: '/admin/subjects' },
          { label: subject.data?.title ?? '…' },
        ]}
      />
      <PageHeader title={subject.data?.title ?? '…'} description="أنشئ الدروس ورتّبها. الدرس يظهر للطلاب فقط إذا كانت المادة منشورة." />
      <ContentManager
        items={lessons.data?.map((l) => ({
          id: l.id,
          title: l.title,
          description: '',
          subtitle: `${l.bankCount} بنك أسئلة`,
          published: l.isPublished,
        }))}
        loading={lessons.loading}
        error={lessons.error}
        onRetry={lessons.reload}
        onChanged={lessons.reload}
        noun="الدرس"
        withDescription={false}
        createLabel="إضافة درس"
        emptyTitle="لا توجد دروس بعد"
        emptyText="أضف درساً لهذه المادة ثم أنشئ بنوك أسئلته."
        deleteWarning="سيتم حذف جميع بنوك الأسئلة والأسئلة التابعة لهذا الدرس، وملفات PDF المرتبطة بها."
        openLink={(id) => ({ to: `/admin/lessons/${id}`, label: 'البنوك' })}
        onCreate={(v) => createLesson(subjectId, v)}
        onUpdate={(id, v) => updateLesson(id, v)}
        onDelete={deleteLesson}
        onPublish={setLessonPublished}
        onMove={(index, dir) =>
          moveItem('lessons', 'sort_order', (lessons.data ?? []).map((l) => l.id), index, dir)
        }
      />
    </>
  );
}
