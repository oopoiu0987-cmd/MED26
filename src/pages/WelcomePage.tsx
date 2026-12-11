import { Link } from 'react-router-dom';
import Button from '../components/Button';
import MedicalIcon from '../components/MedicalIcon';

const logoMask = `url(${import.meta.env.BASE_URL}brand/med26-charcoal.png)`;

const modes = [
  { to: '/subjects', icon: 'book' as const, num: '٠١', title: 'مذاكرة واختبار', text: 'افتح أي بنك أسئلة وذاكر بشرح فوري، أو اختبر نفسك بوقت.', tone: 'bg-accent/[0.12]', tile: 'bg-accent text-accent-fg' },
  { to: '/review', icon: 'bookmark' as const, num: '٠٢', title: 'مراجعة', text: 'ارجع لأخطائك والأسئلة اللي حفظتها في مكان واحد.', tone: 'bg-ink text-[#F6EDE3]', tile: 'bg-honey text-ink' },
  { to: '/flashcards', icon: 'layers' as const, num: '٠٣', title: 'بطاقات', text: 'ثبّت المعلومة ببطاقات سريعة تراجعها متى ما فضيت.', tone: 'bg-honey/25', tile: 'bg-ink text-[#F6EDE3]' },
  { to: '/focus', icon: 'pulse' as const, num: '٠٤', title: 'غرف المذاكرة', text: 'جلسات تركيز تشوف فيها وقتك وتقدمك يكبر.', tone: 'bg-surface border border-border', tile: 'bg-fg text-bg' },
];

export default function WelcomePage() {
  return (
    <div className="landing flex flex-col gap-14 sm:gap-20">
      <section className="hero-card animate-fade-up dark:ring-1 dark:ring-[#F6EDE3]/10 px-6 py-10 sm:px-12 sm:py-14 lg:px-16 lg:py-20">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-10 end-[-6%] -z-10 hidden aspect-[1850/850] w-[58%] bg-[#F6EDE3] opacity-[0.045] lg:block"
          style={{ WebkitMaskImage: logoMask, maskImage: logoMask, WebkitMaskSize: 'contain', maskSize: 'contain', WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat' }}
        />
        <div className="grid items-center gap-12 lg:grid-cols-[1.15fr_1fr]">
          <div className="flex flex-col items-center gap-6 text-center lg:items-start lg:text-start">
            <p className="flex items-center gap-2.5 rounded-full border border-[#F6EDE3]/15 bg-[#F6EDE3]/[0.07] px-4 py-2 text-xs text-[#E9DCCB] sm:text-sm">
              <span className="h-2 w-2 rounded-full bg-honey" />
              بوابة التدريبات والتجميعات · جامعة جازان
            </p>
            <h1 className="hero-title text-balance font-bold">
              كل سؤال خطوة،
              <br />
              <span className="text-honey">وكل فهم فارق.</span>
            </h1>
            <p className="max-w-lg text-base leading-loose text-[#D9CCBE] sm:text-lg">
              ادرس بتركيز، اختبر نفسك، وارجع للشرح متى احتجت — كل تجميعات مقررات <bdi>ميد٢٦</bdi> في مكان واحد.
            </p>
            <div className="mt-2 flex flex-wrap justify-center gap-3 lg:justify-start">
              <Button to="/entry" className="min-h-14 !pe-2 !ps-7 text-base">
                ابدأ رحلة التعلّم
                <span className="btn-knob order-last" aria-hidden="true">
                  <MedicalIcon kind="arrow" className="h-5 w-5" />
                </span>
              </Button>
              <Link
                to="/subjects"
                className="inline-flex min-h-14 items-center rounded-full border-[1.5px] border-[#F6EDE3]/35 px-7 font-semibold text-[#F6EDE3] transition duration-300 hover:border-[#F6EDE3] hover:bg-[#F6EDE3] hover:text-ink motion-safe:hover:-translate-y-0.5"
              >
                استكشف المواد
              </Link>
            </div>
            <p className="text-xs text-[#B9AA9B]">تصفّح كضيف، أو سجّل الدخول لحفظ تقدمك.</p>
          </div>

          {/* Decorative preview of a study question. */}
          <div aria-hidden="true" className="mx-auto w-full max-w-md select-none lg:-rotate-2">
            <div className="flex flex-col gap-4 rounded-[2rem] bg-surface p-5 text-fg shadow-[0_40px_80px_-40px_rgb(0_0_0/0.7)] sm:p-6">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-3">
                  <span className="grid h-11 w-11 place-items-center rounded-2xl bg-accent/15 text-accent">
                    <MedicalIcon kind="heart" className="h-5 w-5" />
                  </span>
                  <span className="flex flex-col">
                    <span className="font-display text-sm font-semibold">فسيولوجيا القلب</span>
                    <span className="text-xs text-muted">وضع المذاكرة</span>
                  </span>
                </span>
                <span className="font-display text-3xl font-bold text-accent/25">Q7</span>
              </div>
              <p dir="ltr" className="text-start text-sm font-medium leading-relaxed">
                All four heart valves are closed and ventricular pressure is rising. Which phase is this?
              </p>
              <div dir="ltr" className="flex flex-col gap-2 text-sm">
                <span className="flex items-center gap-3 rounded-2xl border border-border px-3 py-2.5">
                  <span className="grid h-7 w-7 place-items-center rounded-lg bg-bg text-xs font-bold">A</span>Atrial systole
                </span>
                <span className="flex items-center gap-3 rounded-2xl border-[1.5px] border-ink bg-ink px-3 py-2.5 text-[#F6EDE3] dark:border-honey dark:bg-honey/15 dark:text-fg">
                  <span className="grid h-7 w-7 place-items-center rounded-lg bg-honey text-xs font-bold text-ink">B</span>Isovolumetric contraction
                  <MedicalIcon kind="check" className="ms-auto h-4 w-4 text-honey" />
                </span>
                <span className="flex items-center gap-3 rounded-2xl border border-border px-3 py-2.5">
                  <span className="grid h-7 w-7 place-items-center rounded-lg bg-bg text-xs font-bold">C</span>Rapid ejection
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-bg">
                <div className="h-full w-[35%] rounded-full bg-gradient-to-l from-accent to-honey" />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-7">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow mb-2">طرق المذاكرة</p>
            <h2 className="font-display text-3xl font-bold sm:text-4xl">اختر الطريقة اللي تناسب يومك</h2>
          </div>
          <p className="max-w-sm text-sm leading-loose text-muted">كل بنك أسئلة تقدر تفتحه بأكثر من وضع، وتقدمك ينحفظ معك.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {modes.map((m, i) => (
            <Link
              key={m.to}
              to={m.to}
              style={{ animationDelay: `${i * 70}ms` }}
              className={`group flex min-h-64 animate-fade-up flex-col justify-between gap-8 rounded-[2rem] p-7 transition duration-300 motion-safe:hover:-translate-y-1.5 hover:shadow-glass ${m.tone}`}
            >
              <span className="flex items-center justify-between">
                <span className={`grid h-14 w-14 place-items-center rounded-2xl ${m.tile}`}>
                  <MedicalIcon kind={m.icon} />
                </span>
                <span className="font-display text-sm font-semibold opacity-70">{m.num}</span>
              </span>
              <span className="flex flex-col gap-2">
                <span className="font-display text-2xl font-bold">{m.title}</span>
                <span className="text-sm leading-relaxed opacity-80">{m.text}</span>
                <span className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold">
                  افتح
                  <MedicalIcon kind="arrow" className="h-4 w-4 transition group-hover:-translate-x-1" />
                </span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="relative flex flex-wrap items-center justify-between gap-6 overflow-hidden rounded-[2.5rem] bg-accent px-7 py-10 text-accent-fg sm:px-12">
        <div>
          <h2 className="font-display text-2xl font-bold sm:text-4xl">سؤال اليوم ينتظرك.</h2>
          <p className="mt-2 text-sm text-accent-fg/85 sm:text-base">عشر دقايق كل يوم تفرق في نهاية البلوك.</p>
        </div>
        <Link
          to="/subjects"
          className="group inline-flex min-h-14 items-center gap-3 rounded-full bg-ink pe-2 ps-7 font-semibold text-[#F6EDE3] transition duration-300 motion-safe:hover:-translate-y-0.5 hover:shadow-[0_16px_30px_-14px_rgb(0_0_0/0.6)]"
        >
          ابدأ الآن
          <span className="btn-knob" aria-hidden="true">
            <MedicalIcon kind="arrow" className="h-5 w-5" />
          </span>
        </Link>
      </section>
    </div>
  );
}
