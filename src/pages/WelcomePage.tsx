import Button from '../components/Button';
import Watermark from '../components/Watermark';
import MedicalIcon from '../components/MedicalIcon';

export default function WelcomePage() {
  return (
    <section className="landing relative isolate">
      <div className="relative">
        <Watermark />
        <div className="hero-grid relative z-10 grid items-center gap-12 py-12 lg:grid-cols-[1.2fr_1fr] lg:gap-10 lg:py-20">
          <div className="animate-fade-up">
            <p className="eyebrow mb-7 flex items-center gap-3"><span className="h-px w-8 bg-accent" />مساحةٌ لفهمٍ أعمق</p>
            <h1 className="hero-title text-balance font-semibold">أهلًا وسهلًا بكم في بوابة قناة التدريبات والتجميعات</h1>
            <p className="mt-5 text-xl font-medium leading-loose text-gold sm:text-2xl">كل سؤال خطوة، وكل فهم فارق.</p>
            <p className="mt-4 max-w-md text-base leading-loose text-muted sm:text-lg">بوابتك للتجميعات والتدريبات الخاصة بمقررات <bdi dir="ltr">MED26</bdi>. ادرس بتركيز، اختبر معرفتك، وارجع إلى الشرح لتبني فهمًا يدوم.</p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Button to="/entry">ابدأ رحلة التعلّم <MedicalIcon kind="arrow" /></Button>
              <Button to="/subjects" variant="secondary">استكشف المواد</Button>
            </div>
            <p className="mt-5 text-xs leading-relaxed text-muted">تصفح كضيف، أو سجّل الدخول لحفظ تقدمك.</p>
          </div>
          <div className="brand-space" aria-hidden="true" />
        </div>
      </div>
      <div className="relative z-10 grid gap-6 border-t border-border py-8 sm:grid-cols-3 sm:gap-8">
        {[
          { icon: 'book' as const, title: 'ادرس بإيقاعك', text: 'أسئلة وشروح واضحة، خطوة بخطوة.' },
          { icon: 'pulse' as const, title: 'اختبر فهمك', text: 'تجربة امتحان مركّزة لمراجعة معرفتك.' },
          { icon: 'layers' as const, title: 'تعمّق بثقة', text: 'ارجع للمحفوظات وراجع ما يحتاج اهتمامك.' },
        ].map((item) => <div key={item.title} className="flex items-start gap-4"><span className="icon-tile"><MedicalIcon kind={item.icon} /></span><div><h2 className="text-sm font-semibold">{item.title}</h2><p className="mt-2 text-xs leading-relaxed text-muted">{item.text}</p></div></div>)}
      </div>
    </section>
  );
}
