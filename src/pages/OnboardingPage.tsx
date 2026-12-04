import { useState } from "react";
import { academicYears, saveAcademicContext, useAuth, type AcademicYear } from "../lib/auth";
import { useLocation, useNavigate } from "react-router-dom";
import { safeReturnPath } from "../lib/deployment";

export default function OnboardingPage() {
  const { ready, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = safeReturnPath((location.state as { from?: string } | null)?.from);
  const [error, setError] = useState<string | null>(null);

  if (!ready) return <div className="py-20 text-center text-lg text-muted">جارٍ التحميل…</div>;

  const chooseYear = (year: AcademicYear) => {
    setError(null);
    try {
      saveAcademicContext(user?.id ?? null, { year });
      navigate("/modules", { replace: true, state: { from } });
    } catch {
      setError("تعذّر حفظ اختيارك في هذا المتصفح. اسمح بتخزين بيانات الموقع أو أفرغ مساحة ثم حاول مرة أخرى.");
    }
  };

  return (
    <div className="onboarding-page relative isolate mx-auto max-w-6xl overflow-hidden px-1 py-8 sm:py-14">
      <div className="onboarding-glow" aria-hidden="true" />
      <img src={`${import.meta.env.BASE_URL}brand/med26-charcoal.png`} alt="" aria-hidden="true" className="onboarding-watermark" draggable={false} />
      <section className="relative z-10 text-center">
        <p className="eyebrow">ميد٢٦ · بوابتك التعليمية</p>
        <h1 className="mt-3 text-3xl font-bold leading-relaxed text-fg sm:text-5xl">في أي سنة تدرس؟</h1>
        <p className="mx-auto mt-3 max-w-xl text-base leading-8 text-muted sm:text-lg">اختر السنة، وسيتم نقلك مباشرة إلى صفحة المديولات الخاصة بها.</p>
      </section>
      {error && <p role="alert" className="relative z-10 mt-6 text-center text-sm text-red-600 dark:text-red-400">{error}</p>}
      <section className="relative z-10 mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5" aria-label="سنوات الدراسة">
        {academicYears.map((item, index) => (
          <button key={item.value} type="button" onClick={() => chooseYear(item.value)} className="onboarding-card onboarding-year-card animate-fade-up text-start" style={{ animationDelay: `${index * 70}ms` }}>
            <span className="onboarding-card-number">0{index + 2}</span>
            <span className="relative z-10 mt-8 block text-2xl font-bold sm:text-3xl">{item.label}</span>
            <span className="relative z-10 mt-2 block text-sm text-muted">{item.detail}</span>
            <span className="onboarding-card-arrow" aria-hidden="true">←</span>
          </button>
        ))}
      </section>
    </div>
  );
}
