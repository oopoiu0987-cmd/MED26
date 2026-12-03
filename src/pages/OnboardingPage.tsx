import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";

const STORAGE_KEY = "med26-academic-context-v2";

export default function OnboardingPage() {
  const { ready } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState<"year" | "module">("year");
  const [year, setYear] = useState("");
  const [module, setModule] = useState("");

  if (!ready) {
    return <div className="py-20 text-center text-lg text-muted">جارٍ التحميل…</div>;
  }

  const save = () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ year, module, updatedAt: new Date().toISOString() }),
    );
    navigate("/subjects", { replace: true });
  };

  return (
    <div className="mx-auto max-w-2xl py-8 sm:py-16">
      <div className="glass-panel rounded-3xl p-7 text-center sm:p-12">
        {step === "year" ? (
          <>
            <h1 className="text-3xl font-bold leading-relaxed text-fg sm:text-4xl">
              في أي سنة تدرس؟
            </h1>
            <button
              type="button"
              aria-pressed={year === "second_medicine"}
              onClick={() => setYear("second_medicine")}
              className={`mt-10 w-full rounded-2xl border-2 px-6 py-6 text-xl font-bold transition sm:text-2xl ${
                year === "second_medicine"
                  ? "border-accent bg-accent/10 text-accent"
                  : "border-border bg-surface text-fg hover:border-accent/60"
              }`}
            >
              السنة الثانية طب
            </button>
            <button
              type="button"
              disabled={!year}
              onClick={() => setStep("module")}
              className="mt-7 min-h-12 rounded-2xl bg-accent px-8 py-3 text-lg font-bold text-accent-fg shadow-lg shadow-accent/20 transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40"
            >
              التالي
            </button>
          </>
        ) : (
          <>
            <h1 className="text-3xl font-bold leading-relaxed text-fg sm:text-4xl">
              أي موديول تدرس؟
            </h1>
            <p className="mt-4 text-lg text-muted sm:text-xl">
              اختر موديولك لفتح المحتوى
            </p>
            <button
              type="button"
              aria-pressed={module === "MSS"}
              onClick={() => setModule("MSS")}
              className={`mt-8 w-full rounded-2xl border-2 px-6 py-6 text-2xl font-bold transition ${
                module === "MSS"
                  ? "border-accent bg-accent/10 text-accent"
                  : "border-border bg-surface text-fg hover:border-accent/60"
              }`}
            >
              MSS
            </button>
            <div className="mt-7 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => setStep("year")}
                className="min-h-12 rounded-2xl border border-border bg-surface px-6 py-3 text-lg font-semibold text-fg transition hover:border-accent/60"
              >
                رجوع
              </button>
              <button
                type="button"
                disabled={!module}
                onClick={save}
                className="min-h-12 rounded-2xl bg-accent px-7 py-3 text-lg font-bold text-accent-fg shadow-lg shadow-accent/20 transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40"
              >
                فتح المحتوى
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
