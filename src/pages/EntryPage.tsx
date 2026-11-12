import { Link } from 'react-router-dom';
import PageHeader from '../components/PageHeader';

/**
 * Sign-in options. Google login is not wired yet (Phase 3 adds Supabase Auth),
 * so its button is disabled rather than faked. Guest entry browses content
 * without an account.
 */
export default function EntryPage() {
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
              <h2 className="font-semibold">الدخول بحساب Google</h2>
              <p className="mt-1 text-sm text-muted">لحفظ تقدمك ودرجاتك وإشاراتك المرجعية.</p>
            </div>
          </div>
          <button
            type="button"
            disabled
            className="shrink-0 rounded-full border border-border px-5 py-2.5 text-sm font-medium text-muted disabled:cursor-not-allowed"
          >
            قريباً
          </button>
        </div>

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
              <p className="mt-1 text-sm text-muted">تصفح المواد مباشرة دون إنشاء حساب.</p>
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
