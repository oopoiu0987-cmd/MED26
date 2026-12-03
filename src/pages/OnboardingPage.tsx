import { useState } from "react";
import { useAuth } from "../lib/auth";
import { useNavigate } from "react-router-dom";

const STORAGE_KEY = "med26-academic-context-v2";

const years = [
  { value: "second_medicine", label: "السنة الثانية", detail: "طب وجراحة" },
  { value: "third_medicine", label: "السنة الثالثة", detail: "طب وجراحة" },
  { value: "fourth_medicine", label: "السنة الرابعة", detail: "طب وجراحة" },
  { value: "fifth_medicine", label: "السنة الخامسة", detail: "طب وجراحة" },
];

const modules = [
  { value: "MSS", label: "MSS", detail: "Medical Systems & Sciences", icon: "✦" },
];

export default function OnboardingPage() {
  const { ready } = useAuth();
  const navigate = useNavigate();
  const [currentYear, setCurrentYear] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}").year || "second_medicine";
    } catch {
      return "second_medicine";
    }
  });

  if (!ready) {
    return <div className="py-20 text-center text-lg text-muted">جارٍ التحميل…</div>;
  }

  const choose = (year: string, module?: string) => {
    setCurrentYear(year);
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ year, module: module ?? "", updatedAt: new Date().toISOString() }),
    );
    if (module) navigate("/subjects", { replace: true });
  };

  return (
    <main className="onboarding-page relative isolate mx-auto max-w-6xl overflow-hidden px-1 py-8 sm:py-14">
      <div className="onboarding-glow" aria-hidden="true" />
      <img
        src={`${import.meta.env.BASE_URL}brand/med26-purple.png`}
        alt=""
        aria-hidden="true"
        className="onboarding-watermark"
        draggable={false}
      />

      <section className="relative z-10 text-center">
        <p className="eyebrow">MED26 · بوابتك التعليمية</p>
        <h1 className="mt-3 text-3xl font-bold leading-relaxed text-fg sm:text-5xl">
          اختر مسارك الدراسي
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-base leading-8 text-muted sm:text-lg">
          اضغط على البطاقة المناسبة، وسيتم الانتقال تلقائيًا إلى الخطوة التالية.
        </p>
      </section>

      <section className="relative z-10 mt-9" aria-labelledby="year-title">
        <div className="mb-4 flex items-end justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-accent">الخطوة الأولى</p>
            <h2 id="year-title" className="mt-1 text-2xl font-bold text-fg sm:text-3xl">في أي سنة تدرس؟</h2>
          </div>
          <span className="rounded-full border border-accent/20 bg-accent/10 px-3 py-1 text-xs font-semibold text-accent">اختر بطاقة</span>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {years.map((item, index) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={currentYear === item.value}
              onClick={() => choose(item.value)}
              className={`onboarding-card onboarding-year-card animate-fade-up text-start ${currentYear === item.value ? "is-selected" : ""}`}
              style={{ animationDelay: `${index * 70}ms` }}
            >
              <span className="onboarding-card-number">0{index + 2}</span>
              <span className="relative z-10 mt-8 block text-2xl font-bold sm:text-3xl">{item.label}</span>
              <span className="relative z-10 mt-2 block text-sm text-muted">{item.detail}</span>
              <span className="onboarding-card-arrow" aria-hidden="true">←</span>
            </button>
          ))}
        </div>
      </section>

      <section className="relative z-10 mx-auto mt-12 max-w-3xl" aria-labelledby="module-title">
        <div className="mb-4 text-center">
          <p className="text-sm font-semibold text-accent">الخطوة الثانية</p>
          <h2 id="module-title" className="mt-1 text-2xl font-bold text-fg sm:text-3xl">اختر المديول</h2>
          <p className="mt-2 text-sm text-muted">اضغط على المديول لفتح المحتوى مباشرة.</p>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          {modules.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => choose(currentYear, item.value)}
              className="onboarding-card onboarding-module-card text-start"
            >
              <span className="onboarding-module-icon" aria-hidden="true">{item.icon}</span>
              <span className="relative z-10 mt-5 block text-4xl font-black tracking-wide text-accent">{item.label}</span>
              <span className="relative z-10 mt-2 block text-sm text-muted">{item.detail}</span>
              <span className="onboarding-open-label">فتح المحتوى مباشرة <span aria-hidden="true">←</span></span>
            </button>
          ))}
        </div>
      </section>
    </main>
  );
}
