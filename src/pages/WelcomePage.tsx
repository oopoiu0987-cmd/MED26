import Button from '../components/Button';
import MedicalIcon from '../components/MedicalIcon';

const story = [
  { icon: 'book' as const, step: '01', title: 'اكتشف', text: 'اختر المادة التي تريد أن تبني فيها فهمًا حقيقيًا.' },
  { icon: 'pulse' as const, step: '02', title: 'تدرّب', text: 'حوّل كل سؤال إلى لحظة قياس وتقدّم.' },
  { icon: 'layers' as const, step: '03', title: 'أتقن', text: 'راجع نقاطك بذكاء وادخل الاختبار بثقة.' },
];

export default function WelcomePage() {
  return (
    <section className="landing relative isolate">
      <div className="relative z-10">
        <div className="hero-grid grid items-center gap-12 py-10 lg:grid-cols-[1.12fr_.88fr] lg:gap-16 lg:py-20">
          <div className="animate-fade-up">
            <div className="mb-7 inline-flex items-center gap-3 rounded-full border border-accent/25 bg-accent/10 px-4 py-2 text-xs font-semibold text-accent">
              <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60" /><span className="relative inline-flex h-2 w-2 rounded-full bg-accent" /></span>
              مساحةٌ لفهمٍ أعمق
            </div>
            <h1 className="hero-title max-w-3xl font-semibold">كل سؤال يفتح لك <span className="highlight">بابًا جديدًا</span> في الطب.</h1>
            <p className="mt-6 max-w-xl text-xl font-semibold leading-loose text-gold sm:text-2xl">تعلّمك ليس قائمة مهام، بل رحلة تتقدّم فيها كل يوم.</p>
            <p className="mt-4 max-w-xl text-base leading-loose text-muted sm:text-lg">MED26 منصة عربية للتجميعات والتدريبات الطبية؛ تجمع لك الدراسة، الاختبار، المراجعة، وغرف التركيز في تجربة واحدة نابضة.</p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Button to="/entry">ابدأ رحلتك <MedicalIcon kind="arrow" /></Button>
              <Button to="/subjects" variant="secondary">استكشف المواد</Button>
            </div>
            <p className="mt-5 text-xs leading-relaxed text-muted">تصفح كضيف، أو سجّل الدخول لحفظ تقدّمك بين الجلسات.</p>
          </div>
          <div className="brand-space" aria-label="هوية MED26 البصرية" role="img" />
        </div>

        <div className="story-rail grid gap-4 border-y border-border/70 py-7 sm:grid-cols-3 sm:gap-5">
          {story.map((item) => (
            <div key={item.step} className="story-node animate-fade-up" style={{ animationDelay: `${Number(item.step) * 90}ms` }}>
              <div className="mb-5 flex items-center justify-between">
                <span className="icon-tile"><MedicalIcon kind={item.icon} /></span>
                <span className="font-mono text-xs tracking-[.22em] text-accent/70">{item.step}</span>
              </div>
              <h2 className="text-lg font-semibold">{item.title}</h2>
              <p className="mt-2 text-sm leading-loose text-muted">{item.text}</p>
            </div>
          ))}
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-center">
          <div className="glass-panel rounded-3xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="text-sm font-semibold">إضافة جديدة</span>
              <span className="rounded-full bg-gold/15 px-3 py-1 text-xs font-semibold text-gold">المسار الذكي</span>
              <span className="text-sm text-muted">ابدأ من المادة، واترك المنصة تقترح عليك الخطوة التالية.</span>
            </div>
          </div>
          <Button to="/focus" variant="secondary">افتح مساحة التركيز <MedicalIcon kind="arrow" /></Button>
        </div>
      </div>
    </section>
  );
}
