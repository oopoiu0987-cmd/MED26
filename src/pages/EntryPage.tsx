import { useState } from 'react';
import { Link } from 'react-router-dom';
import PageHeader from '../components/PageHeader';
import { useAuth } from '../lib/auth';

/**
 * Sign-in options. Google sign-in uses Supabase Auth when configured; otherwise the
 * button stays disabled. Guest entry browses published content without an account.
 */
export default function EntryPage() {
  const { configured, loading, user, signInWithGoogle, signOut } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<void>) => {
    setError(null);
    setBusy(true);
    try {
      await action();
    } catch {
      setError('تعذّر إكمال العملية. حاول مرة أخرى.');
    } finally {
      setBusy(false);
    }
  };

  const googleLabel = user ? 'تسجيل الخروج' : configured ? 'الدخول' : 'قريباً';
  const googleDisabled = loading || busy || (!user && !configured);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="طريقة الدخول" description="اختر طريقة الدخول للمتابعة إلى المواد والتدريبات." />

      <div className="grid gap-4">
        <div className="flex flex-col gap-5 rounded-3xl border border-border bg-surface p-6 shadow-sm animate-fade-up sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-border bg-bg text-lg font-bold" aria-hidden="true">
              G
            </div>
            <div>
              <h2 className="font-semibold">{user ? 'أنت مسجّل الدخول' : 'الدخول بحساب Google'}</h2>
              <p className="mt-1 text-sm text-muted">
                {user
                  ? user.user_metadata?.full_name ?? user.email ?? 'حساب Google'
                  : 'لحفظ تقدمك ودرجاتك وإشاراتك المرجعية.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={googleDisabled}
            onClick={() => run(user ? signOut : signInWithGoogle)}
            className={`shrink-0 rounded-full px-5 py-2.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${
              user || configured
                ? 'bg-accent font-semibold text-accent-fg shadow-lg shadow-accent/20 hover:-translate-y-0.5'
                : 'border border-border text-muted'
            }`}
          >
            {busy ? 'جارٍ التنفيذ…' : googleLabel}
          </button>
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        )}

        <div className="flex flex-col gap-5 rounded-3xl border border-border bg-surface p-6 shadow-sm animate-fade-up sm:flex-row sm:items-center sm:justify-between" style={{ animationDelay: '80ms' }}>
          <div className="flex items-center gap-4">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-accent/10 text-accent" aria-hidden="true">
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8">
                <circle cx="12" cy="8" r="4" />
                <path strokeLinecap="round" d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
              </svg>
            </div>
            <div>
              <h2 className="font-semibold">الدخول كضيف</h2>
              <p className="mt-1 text-sm text-muted">تصفح المواد مباشرة دون إنشاء حساب. يُحفظ تقدمك في هذا المتصفح فقط.</p>
            </div>
          </div>
          <Link
            to="/subjects"
            className="shrink-0 rounded-full bg-accent px-5 py-2.5 text-center text-sm font-semibold text-accent-fg shadow-lg shadow-accent/20 transition hover:-translate-y-0.5"
          >
            متابعة كضيف
          </Link>
        </div>
      </div>
    </div>
  );
}
