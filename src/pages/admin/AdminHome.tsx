import PageHeader from '../../components/PageHeader';
import ContentCard from '../../components/ContentCard';
import { useAuth } from '../../lib/auth';

export default function AdminHome() {
  const { role } = useAuth();
  return (
    <>
      <PageHeader title="لوحة الإدارة" description="إدارة المواد والدروس وبنوك الأسئلة، ونشرها للطلاب." />
      <div className="grid gap-4 sm:grid-cols-2">
        <ContentCard
          title="شات الإدارة"
          description="قنوات خاصة للتجميعات والتدريبات، مع رسائل وصور وملفات وإدارة أعضاء القناة."
          to="/admin/chat"
          index={0}
        />
        <ContentCard title="مركز المنصة" description="إحصاءات المحتوى، بلاغات الطلاب، البطاقات، البحث والأرشيف وسجل النشاط." to="/admin/platform" index={0} />
        {role === 'owner' && (
          <ContentCard
            title="سجل النشاط الكامل"
            description="سجل الطلاب والإداريين: الاختبارات والإجابات والمحفوظات وتغييرات المحتوى، مع بحث وتصفح وروابط مباشرة."
            to="/admin/platform?tab=log"
            index={1}
          />
        )}
        <ContentCard
          title="المحتوى"
          description="إنشاء المواد والدروس وبنوك الأسئلة، ورفع ملفات PDF واستيراد JSON."
          to="/admin/subjects"
          index={0}
        />
        {role === 'owner' && (
          <ContentCard
            title="الإداريون"
            description="منح صلاحية المشرف أو سحبها. متاح للمالك فقط."
            to="/admin/team"
            index={1}
          />
        )}
      </div>
    </>
  );
}
