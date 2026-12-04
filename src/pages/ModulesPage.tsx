import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import EmptyState from "../components/EmptyState";
import { academicYears, saveAcademicContext, useAcademicContext, useAuth } from "../lib/auth";
import { safeReturnPath } from "../lib/deployment";
import { LoadingBlock } from "../components/admin/ui";

export default function ModulesPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const from = safeReturnPath((location.state as { from?: string } | null)?.from);
  const { user, ready } = useAuth();
  const context = useAcademicContext();
  const [error, setError] = useState<string | null>(null);
  const year = context.year;
  const label = academicYears.find((item) => item.value === year)?.label ?? "السنة الدراسية";
  const modules = year === "second_medicine"
    ? [{ value: "MSS" as const, title: "MSS", detail: "Medical Systems & Sciences", icon: "✦" }]
    : [];

  if (!ready) return <LoadingBlock label="جارٍ التحقق من تسجيل الدخول…" />;
  if (!year) {
    return <Navigate to="/onboarding" replace state={{ from }} />;
  }

  const chooseModule = (module: "MSS") => {
    setError(null);
    try {
      saveAcademicContext(user?.id ?? null, { year, module });
      navigate(from, { replace: true });
    } catch {
      setError("تعذّر حفظ اختيارك في هذا المتصفح. اسمح بتخزين بيانات الموقع أو أفرغ مساحة ثم حاول مرة أخرى.");
    }
  };

  return (
    <div className="onboarding-page relative isolate mx-auto max-w-5xl overflow-hidden px-1 py-8 sm:py-14">
      <div className="onboarding-glow" aria-hidden="true" />
      <img src={`${import.meta.env.BASE_URL}brand/med26-nocturne.png`} alt="" aria-hidden="true" className="onboarding-watermark" draggable={false} />
      <section className="relative z-10 text-center">
        <p className="eyebrow">MED26 · {label}</p>
        <h1 className="mt-3 text-3xl font-bold leading-relaxed text-fg sm:text-5xl">اختر المديول</h1>
        <p className="mx-auto mt-3 max-w-xl text-base leading-8 text-muted sm:text-lg">هذه صفحة المديولات الخاصة بـ {label}. اضغط على البطاقة لفتح المحتوى مباشرة.</p>
      </section>
      {error && <p role="alert" className="relative z-10 mt-6 text-center text-sm text-red-600 dark:text-red-400">{error}</p>}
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
          <EmptyState title="لا توجد مديولات متاحة لهذه السنة حالياً" description="يمكنك تغيير السنة للاطلاع على المحتوى المتاح. لا تُغيّر السنة الدراسية أو المديولات صلاحيات حسابك." action={<Link to="/onboarding" state={{ from }} className="inline-flex min-h-11 items-center rounded-full border border-border px-5 py-2 text-sm font-semibold hover:border-accent hover:text-accent">تغيير السنة</Link>} />
        )}
      </section>
    </div>
  );
}
