import { useMemo } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import EmptyState from "../components/EmptyState";

const STORAGE_KEY = "med26-academic-context-v2";
const yearLabels: Record<string, string> = {
  second_medicine: "السنة الثانية",
  third_medicine: "السنة الثالثة",
  fourth_medicine: "السنة الرابعة",
  fifth_medicine: "السنة الخامسة",
  sixth_medicine: "السنة السادسة",
};

export default function ModulesPage() {
  const navigate = useNavigate();
  const context = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    } catch {
      return {};
    }
  }, []);
  const year = typeof context.year === "string" ? context.year : "";
  const label = yearLabels[year] ?? "السنة الدراسية";
  const modules = year === "second_medicine"
    ? [{ value: "MSS", title: "MSS", detail: "Medical Systems & Sciences", icon: "✦" }]
    : [];

  if (!year) {
    return <Navigate to="/onboarding" replace />;
  }

  const chooseModule = (module: string) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...context, year, module, updatedAt: new Date().toISOString() }));
    navigate("/subjects", { replace: true });
  };

  return (
    <main className="onboarding-page relative isolate mx-auto max-w-5xl overflow-hidden px-1 py-8 sm:py-14">
      <div className="onboarding-glow" aria-hidden="true" />
      <img src={`${import.meta.env.BASE_URL}brand/med26-purple.png`} alt="" aria-hidden="true" className="onboarding-watermark" draggable={false} />
      <section className="relative z-10 text-center">
        <p className="eyebrow">MED26 · {label}</p>
        <h1 className="mt-3 text-3xl font-bold leading-relaxed text-fg sm:text-5xl">اختر المديول</h1>
        <p className="mx-auto mt-3 max-w-xl text-base leading-8 text-muted sm:text-lg">هذه صفحة المديولات الخاصة بـ {label}. اضغط على البطاقة لفتح المحتوى مباشرة.</p>
      </section>
      <section className="relative z-10 mx-auto mt-10 max-w-3xl" aria-label="المديولات المنشورة">
        {modules.length > 0 ? (
          <div className="grid gap-5 sm:grid-cols-2">
            {modules.map((item) => (
              <button key={item.value} type="button" onClick={() => chooseModule(item.value)} className="onboarding-card onboarding-module-card text-start">
                <span className="onboarding-module-icon" aria-hidden="true">{item.icon}</span>
                <span className="relative z-10 mt-5 block text-4xl font-black tracking-wide text-accent">{item.title}</span>
                <span className="relative z-10 mt-2 block text-sm text-muted">{item.detail}</span>
                <span className="onboarding-open-label">فتح المحتوى مباشرة <span aria-hidden="true">←</span></span>
              </button>
            ))}
          </div>
        ) : (
          <EmptyState title="لا توجد مديولات منشورة لهذه السنة بعد" description="سيظهر المديول هنا تلقائيًا عندما ينشره المسؤول لهذه السنة." action={<Link to="/onboarding" className="inline-flex min-h-11 items-center rounded-full border border-border px-5 py-2 text-sm font-semibold hover:border-accent hover:text-accent">تغيير السنة</Link>} />
        )}
      </section>
    </main>
  );
}
