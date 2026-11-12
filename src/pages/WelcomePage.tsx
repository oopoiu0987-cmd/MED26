import Button from '../components/Button';
import Watermark from '../components/Watermark';
import MedicalIcon from '../components/MedicalIcon';

export default function WelcomePage() {
  return (
    <section className="relative -mx-4 -my-8 flex min-h-[calc(100dvh-4rem)] flex-col justify-center overflow-hidden px-6 py-16 sm:-mx-6 sm:-my-12 sm:px-8 lg:-mx-8 lg:px-12">
      <div aria-hidden="true" className="hero-grid pointer-events-none absolute inset-0" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -start-32 top-10 h-96 w-96 rounded-full bg-accent/10 blur-[100px]"
      />
      <Watermark />
      <div className="relative z-10 grid items-center gap-12 lg:grid-cols-[1.25fr_1fr]">
        <div className="max-w-2xl animate-fade-up">
          <p className="mb-7 inline-flex items-center gap-3 rounded-full border border-accent/25 bg-accent/5 px-4 py-2 text-xs font-medium text-accent">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" /> بوابتك للتعلّم الطبي
          </p>
          <p dir="ltr" className="mb-5 text-start text-xs font-semibold tracking-[0.3em] text-muted">
            MED26 / MEDICAL EDUCATION
          </p>
          <h1 className="text-balance text-4xl font-bold leading-[1.65] tracking-tight sm:text-5xl sm:leading-[1.6]">
            أهلاً بكم في بوابة قناة التجميعات والتدريبات
          </h1>
          <p className="mt-6 max-w-lg text-base leading-loose text-muted">
            مساحة تجمع موادك وأسئلتك وشروحك. تعلّم بتركيز، اختبر فهمك، وتابع تقدّمك خطوة بخطوة.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-4">
            <Button to="/entry" className="min-w-40">
              ابدأ <span aria-hidden="true">←</span>
            </Button>
            <Button to="/subjects" variant="ghost">
              استكشف المواد
            </Button>
          </div>
          <p className="mt-6 text-xs leading-loose text-muted">حساب Google لحفظ تقدّمك، أو متابعة مباشرة كضيف.</p>
        </div>
        <div
          aria-hidden="true"
          className="relative mx-auto hidden aspect-square w-full max-w-[390px] items-center justify-center sm:flex"
        >
          <div className="absolute inset-4 rounded-full border border-accent/10" />
          <div className="absolute inset-12 rounded-full border border-dashed border-accent/20" />
          <div className="absolute inset-20 rounded-full bg-accent/5" />
          <div className="medical-orbit glass-panel relative grid h-40 w-40 place-items-center rounded-[2.5rem] text-accent shadow-2xl shadow-accent/10">
            <MedicalIcon className="h-24 w-24" />
          </div>
          <div className="glass-panel absolute start-0 top-10 flex items-center gap-3 rounded-2xl p-4 text-sm">
            <MedicalIcon kind="book" />
            <span>تعلّم بعمق</span>
          </div>
          <div className="glass-panel absolute bottom-10 end-0 flex items-center gap-3 rounded-2xl p-4 text-sm">
            <MedicalIcon kind="brain" />
            <span>اختبر فهمك</span>
          </div>
          <span className="absolute bottom-6 start-12 text-[10px] tracking-[0.25em] text-muted" dir="ltr">
            LEARN. PRACTICE. PROGRESS.
          </span>
        </div>
      </div>
      <div className="relative mt-14 grid gap-5 border-t border-border/60 pt-7 sm:grid-cols-3 lg:mt-16">
        {[
          ['01', 'دراسة بفهم', 'أسئلة تفاعلية مع التصحيح والشرح.'],
          ['02', 'تدريب بثقة', 'اختبر معلوماتك في بيئة تساعدك على التركيز.'],
          ['03', 'مراجعة بتركيز', 'ارجع لأخطائك وأسئلتك المحفوظة.'],
        ].map(([number, title, text]) => (
          <div key={number} className="flex gap-4">
            <span className="shrink-0 pt-1 font-mono text-xs text-accent">{number}</span>
            <div>
              <h2 className="text-sm font-semibold">{title}</h2>
              <p className="mt-1 text-xs leading-loose text-muted">{text}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
