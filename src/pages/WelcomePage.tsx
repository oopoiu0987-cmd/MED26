import Button from '../components/Button';
import Watermark from '../components/Watermark';
import MedicalIcon from '../components/MedicalIcon';

export default function WelcomePage() {
  return (
    <section className="landing relative isolate">
      <Watermark />
      <div className="hero-grid relative z-10 grid items-center gap-12 py-12 lg:grid-cols-2 lg:gap-16 lg:py-20">
        <div className="animate-fade-up">
          <p className="eyebrow mb-7 flex items-center gap-3"><span className="h-px w-8 bg-accent" />مساحةٌ لفهمٍ أعمق</p>
          <h1 className="hero-title text-balance font-semibold">كل سؤال خطوة.<br /><span className="text-gold">وكل فهمٍ فارق.</span></h1>
          <p className="mt-6 max-w-md text-base leading-loose text-muted sm:text-lg">بوابتك للتجميعات والتدريبات الطبية. ادرس بتركيز، اختبر معرفتك، وارجع إلى الشرح لتبني فهماً يدوم.</p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Button to="/entry">ابدأ رحلة التعلّم <MedicalIcon kind="arrow" /></Button>
            <Button to="/subjects" variant="secondary">استكشف المواد</Button>
          </div>
          <p className="mt-5 text-xs leading-relaxed text-muted">تصفح كضيف، أو سجّل الدخول لحفظ تقدمك.</p>
        </div>
        <div className="medical-object animate-fade-in" aria-hidden="true">
          <div className="object-orbit orbit-one" /><div className="object-orbit orbit-two" />
          <div className="specimen">
            <div className="specimen-top"><span>MED26</span><span>LEARNING / REFINED</span></div>
            <svg className="medical-sculpture" viewBox="0 0 320 300" fill="none">
              <defs>
                <linearGradient id="glass" x1="68" y1="25" x2="255" y2="280" gradientUnits="userSpaceOnUse"><stop stopColor="#E5DCFF" stopOpacity=".75" /><stop offset=".45" stopColor="#7864D8" stopOpacity=".22" /><stop offset="1" stopColor="#B9ABEF" stopOpacity=".55" /></linearGradient>
                <linearGradient id="edge" x1="60" y1="50" x2="260" y2="260"><stop stopColor="#F4F2FA" stopOpacity=".8" /><stop offset="1" stopColor="#7864D8" stopOpacity=".1" /></linearGradient>
              </defs>
              <path d="M130 36h60v78h78v60h-78v78h-60v-78H52v-60h78V36Z" fill="url(#glass)" stroke="url(#edge)" strokeWidth="1.2" />
              <path d="m130 36 23-16h60v78h78v60l-23 16M190 114l23-16M190 174l23-16h78M190 252l23-16v-78" stroke="#B9ABEF" strokeOpacity=".4" />
              <path d="M52 145h58l18-23 23 48 22-34 14 9h81" stroke="#EEE8FF" strokeWidth="1.5" />
              <circle cx="151" cy="170" r="4" fill="#E7DFFF" />
            </svg>
            <div className="specimen-bottom"><span>KNOWLEDGE.<br />WITH CLARITY.</span><span className="specimen-index">26</span></div>
          </div>
          <div className="object-caption"><span className="h-px w-8 bg-border" />التفاصيل تصنع الفهم<span className="h-px w-8 bg-border" /></div>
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
