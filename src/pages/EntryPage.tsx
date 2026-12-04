import { useState } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { safeReturnPath } from "../lib/deployment";
import PageHeader from "../components/PageHeader";
import { useAuth } from "../lib/auth";

/**
 * Sign-in options. Google sign-in uses Supabase Auth when configured; otherwise the
 * button stays disabled. Guest entry browses published content without an account.
 */
export default function EntryPage() {
  const { configured, loading, ready, sessionError, retrySession, roleError, user, signInWithGoogle, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const from = safeReturnPath(
    params.get("next") ?? (location.state as { from?: string } | null)?.from,
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<void>) => {
    setError(null);
    setBusy(true);
    try {
      await action();
    } catch {
      setError("تعذّر إكمال العملية. حاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  };

  if (
    ready && user && !roleError &&
    (params.has("next") || (location.state as { from?: string } | null)?.from)
  )
    return <Navigate to={from} replace />;
  const googleLabel = user ? "تسجيل الخروج" : configured ? "الدخول" : "قريباً";
  const googleDisabled = loading || busy || (!user && !configured);

  return (
    <div className="mx-auto max-w-2xl py-4 sm:py-10">
      <PageHeader
        title="طريقة الدخول"
        description="اختر طريقة الدخول للمتابعة إلى المواد والتدريبات."
      />

      {sessionError && (
        <p role="alert" className="mb-4 text-sm text-red-600 dark:text-red-400">
          تعذّر استعادة جلسة الحساب. تحقق من الاتصال ثم{" "}
          <button type="button" className="underline" onClick={retrySession}>أعد المحاولة</button>.
        </p>
      )}
      <div className="grid gap-4">
        <div className="flex flex-col gap-5 rounded-3xl glass-panel p-6 shadow-sm animate-fade-up sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div
              className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-border bg-bg text-lg font-bold"
              aria-hidden="true"
            >
              <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M21.6 12.2c0-.7-.1-1.4-.2-2.2H12v4.2h5.4a4.6 4.6 0 0 1-2 3v2.7h3.3c2-1.8 2.9-4.4 2.9-7.7Z"
                />
                <path
                  fill="#34A853"
                  d="M12 22c2.7 0 5-.9 6.7-2.4l-3.3-2.6c-.9.6-2 1-3.4 1-2.6 0-4.9-1.8-5.7-4.2H2.9v2.7A10 10 0 0 0 12 22Z"
                />
                <path
                  fill="#FBBC05"
                  d="M6.3 13.8a6 6 0 0 1 0-3.6V7.5H2.9a10 10 0 0 0 0 9l3.4-2.7Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 6c1.5 0 2.8.5 3.8 1.5L18.7 4A10 10 0 0 0 2.9 7.5l3.4 2.7C7.1 7.8 9.4 6 12 6Z"
                />
              </svg>
            </div>
            <div>
              <h2 className="font-semibold">
                {user ? "أنت مسجّل الدخول" : "الدخول بحساب Google"}
              </h2>
              <p className="mt-1 text-sm text-muted">
                {user
                  ? (user.user_metadata?.full_name ??
                    user.email ??
                    "حساب Google")
                  : "لحفظ تقدمك ودرجاتك وإشاراتك المرجعية."}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={googleDisabled}
            onClick={() => run(user ? async () => {
              try {
                sessionStorage.setItem("med26-just-signed-out", "1");
                sessionStorage.setItem("med26-require-academic-after-login", "1");
              } catch { /* Unavailable storage */ }
              await signOut();
            } : async () => {
              try { sessionStorage.setItem("med26-require-academic-after-login", "1"); } catch { /* Unavailable storage */ }
              await signInWithGoogle(from);
            })}
            className={`shrink-0 rounded-full px-5 py-2.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${
              user || configured
                ? "bg-accent font-semibold text-accent-fg shadow-lg shadow-accent/20 hover:-translate-y-0.5"
                : "border border-border text-muted"
            }`}
          >
            {busy ? "جارٍ التنفيذ…" : googleLabel}
          </button>
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        )}

        <div
          className="flex flex-col gap-5 rounded-3xl glass-panel p-6 shadow-sm animate-fade-up sm:flex-row sm:items-center sm:justify-between"
          style={{ animationDelay: "80ms" }}
        >
          <div className="flex items-center gap-4">
            <div
              className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-accent/10 text-accent"
              aria-hidden="true"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-6 w-6"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <circle cx="12" cy="8" r="4" />
                <path
                  strokeLinecap="round"
                  d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"
                />
              </svg>
            </div>
            <div>
              <h2 className="font-semibold">الدخول كضيف</h2>
              <p className="mt-1 text-sm text-muted">
                تصفح المواد مباشرة دون إنشاء حساب. يُحفظ تقدمك في هذا المتصفح
                فقط.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loading || busy}
            onClick={() => run(async () => {
              if (user || sessionError) await signOut();
              navigate("/onboarding", {
                state: { from: /^\/admin([/?]|$)/i.test(from) ? "/subjects" : from },
              });
            })}
            className="shrink-0 rounded-full bg-accent px-5 py-2.5 text-center text-sm font-semibold text-accent-fg shadow-lg shadow-accent/20 transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
          >
            متابعة كضيف
          </button>
        </div>
      </div>
    </div>
  );
}
