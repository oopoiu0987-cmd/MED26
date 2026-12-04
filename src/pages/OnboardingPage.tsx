import { useAuth } from "../lib/auth";
import { useNavigate } from "react-router-dom";

const STORAGE_KEY = "med26-academic-context-v2";

const years = [
  { value: "second_medicine", label: "السنة الثانية", detail: "طب وجراحة" },
  { value: "third_medicine", label: "السنة الثالثة", detail: "طب وجراحة" },
  { value: "fourth_medicine", label: "السنة الرابعة", detail: "طب وجراحة" },
  { value: "fifth_medicine", label: "السنة الخامسة", detail: "طب وجراحة" },
  { value: "sixth_medicine", label: "السنة السادسة", detail: "طب وجراحة" },
];

export default function OnboardingPage() {
  const { ready } = useAuth();
  const navigate = useNavigate();

  if (!ready) return <div className="py-20 text-center text-lg text-muted">جارٍ التحميل…</div>;

  const chooseYear = (year: string) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ year, module: "", updatedAt: new Date().toISOString() }));
    navigate("/modules", { replace: true });
  };

  return (
    <main className="onboarding-page relative isolate mx-auto max-w-6xl overflow-hidden px-1 py-8 sm:py-14">
      <div className="onboarding-glow" aria-hidden="true" />
      <img src={`${import.meta.env.BASE_URL}brand/med26-purple.png`} alt="" aria-hidden="true" className="onboarding-watermark" draggable={false} />
      <section className="relative z-10 text-center">
        <p className="eyebrow">MED26 · بوابتك التعليمية</p>
        <h1 className="mt-3 text-3xl font-bold leading-relaxed text-fg sm:text-5xl">في أي سنة تدرس؟</h1>
        <p className="mx-auto mt-3 max-w-xl text-base leading-8 text-muted sm:text-lg">اختر السنة، وسيتم نقلك مباشرة إلى صفحة المديولات الخاصة بها.</p>
      </section>
      <section className="relative z-10 mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5" aria-label="سنوات الدراسة">
        {years.map((item, index) => (
          <button key={item.value} type="button" onClick={() => chooseYear(item.value)} className="onboarding-card onboarding-year-card animate-fade-up text-start" style={{ animationDelay: `${index * 70}ms` }}>
            <span className="onboarding-card-number">0{index + 2}</span>
            <span className="relative z-10 mt-8 block text-2xl font-bold sm:text-3xl">{item.label}</span>
            <span className="relative z-10 mt-2 block text-sm text-muted">{item.detail}</span>
            <span className="onboarding-card-arrow" aria-hidden="true">←</span>
          </button>
        ))}
      </section>
    </main>
  );
}
