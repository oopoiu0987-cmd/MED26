import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import PageHeader from "../components/PageHeader";
import { ActionButton, Notice } from "../components/admin/ui";
import { useAuth } from "../lib/auth";

const STORAGE_KEY = "med26-academic-context";

export default function OnboardingPage() {
  const { user, ready } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState<"year" | "module">("year");
  const [year, setYear] = useState("");
  const [module, setModule] = useState("");
  if (!ready) return <div className="py-20 text-center text-muted">جارٍ تجهيز مسارك الدراسي…</div>;
  if (!user) return <Navigate to="/entry" replace />;
  const save = () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ year, module, updatedAt: new Date().toISOString() }));
    navigate("/subjects", { replace: true });
  };
  return (
    <div className="mx-auto max-w-2xl py-4 sm:py-10">
      <PageHeader title="لنجهّز مسارك الدراسي" description="اختر السنة والموديول لتظهر لك مواد MED26 المناسبة فقط." />
      <div className="glass-panel space-y-6 rounded-3xl p-6 sm:p-8">
        <div className="flex items-center gap-2 text-xs text-muted"><span className="rounded-full bg-accent px-3 py-1 text-accent-fg">{step === "year" ? "١" : "٢"}</span><span>اختيار {step === "year" ? "السنة" : "الموديول"}</span></div>
        {step === "year" ? <>
          <div><h2 className="text-2xl font-semibold text-fg">أي سنة تدرس؟</h2><p className="mt-2 text-sm text-muted">سيُستخدم اختيارك لترتيب المحتوى الدراسي.</p></div>
          <button type="button" aria-pressed={year === "second_medicine"} onClick={() => setYear("second_medicine")} className={`w-full rounded-2xl border p-5 text-start transition ${year === "second_medicine" ? "border-accent bg-accent/10 text-accent" : "border-border bg-surface hover:border-accent/50"}`}><span className="block text-lg font-semibold">السنة الثانية طب</span><span className="mt-1 block text-sm text-muted">Second Year Medicine</span></button>
          <ActionButton disabled={!year} onClick={() => setStep("module")}>التالي</ActionButton>
        </> : <>
          <div><h2 className="text-2xl font-semibold text-fg">أي موديول تدرس؟</h2><p className="mt-2 text-sm text-muted">اختر الموديول لتنتقل إلى المحتوى المنشور الخاص به.</p></div>
          <button type="button" aria-pressed={module === "MSS"} onClick={() => setModule("MSS")} className={`w-full rounded-2xl border p-5 text-start transition ${module === "MSS" ? "border-accent bg-accent/10 text-accent" : "border-border bg-surface hover:border-accent/50"}`}><span className="block text-lg font-semibold">MSS</span><span className="mt-1 block text-sm text-muted">Medical Sciences — المحتوى التدريبي</span></button>
          {!module && <Notice tone="warning">اختر MSS ثم اضغط «عرض المحتوى».</Notice>}
          <div className="flex flex-wrap gap-3"><ActionButton variant="secondary" onClick={() => setStep("year")}>رجوع</ActionButton><ActionButton disabled={!module} onClick={save}>عرض المحتوى</ActionButton></div>
        </>}
      </div>
    </div>
  );
}
