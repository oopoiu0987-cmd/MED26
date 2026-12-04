import { Link } from "react-router-dom";
import { useAuth } from "../../lib/auth";
import { ATTEMPT_LABEL, attemptState, percent } from "../../lib/sessionRules";
import { examStatus } from "../../lib/quiz";
import { useAsync } from "../../lib/useAsync";
import { LoadingBlock, Notice } from "../admin/ui";

const dateFormat = new Intl.DateTimeFormat("ar", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

/**
 * Attempt history for one bank: attempt count, latest and best scores, and each attempt.
 * Every attempt is kept, including abandoned ones. Shown only to signed-in students.
 */
export default function ExamHistory({ bankId, limit = 10 }: { bankId: string; limit?: number }) {
  const { ready, user } = useAuth();
  const status = useAsync(
    () => (user ? examStatus(bankId) : Promise.resolve(null)),
    `${bankId}|${ready}|${user?.id ?? "guest"}`,
  );

  if (!ready || (user && status.loading)) return <LoadingBlock label="جارٍ تحميل السجل…" />;
  if (!user) {
    return (
      <p className="text-sm text-muted">
        <Link to="/entry" className="text-accent hover:underline">
          سجّل الدخول
        </Link>{" "}
        لحفظ محاولاتك وعرض سجلها.
      </p>
    );
  }
  if (status.error) return <Notice tone="error">تعذّر تحميل سجل المحاولات.</Notice>;
  const data = status.data;
  if (!data) return null;

  const { stats, attempts } = data;
  const latest = stats.latest ? `${stats.latest.score} / ${stats.latest.total}` : "—";
  const best = stats.best ? `${stats.best.score} / ${stats.best.total} (${percent(stats.best.score, stats.best.total)}%)` : "—";

  return (
    <section aria-label="سجل المحاولات" className="space-y-4">
      <dl className="grid grid-cols-3 gap-3 text-center">
        <div className="rounded-2xl border border-border bg-surface px-3 py-3">
          <dt className="text-xs text-muted">المحاولات</dt>
          <dd className="mt-1 text-xl font-bold tabular-nums">{stats.attempt_count}</dd>
        </div>
        <div className="rounded-2xl border border-border bg-surface px-3 py-3">
          <dt className="text-xs text-muted">آخر نتيجة</dt>
          <dd className="mt-1 text-sm font-semibold tabular-nums">{latest}</dd>
        </div>
        <div className="rounded-2xl border border-border bg-surface px-3 py-3">
          <dt className="text-xs text-muted">أفضل نتيجة</dt>
          <dd className="mt-1 text-sm font-semibold tabular-nums">{best}</dd>
        </div>
      </dl>

      {attempts.length > 0 && (
        <ol className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface text-sm">
          {attempts.slice(0, limit).map((a, i) => {
            const state = attemptState(a);
            return (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <span className="text-muted">
                  المحاولة {stats.attempt_count - i}
                  {a.started_at && ` · ${dateFormat.format(new Date(a.started_at))}`}
                </span>
                <span className="flex items-center gap-3">
                  {state === "completed" && (
                    <span className="font-semibold tabular-nums">
                      {a.score} / {a.total}
                    </span>
                  )}
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs ${
                      state === "completed"
                        ? "bg-accent/10 text-accent"
                        : state === "open"
                          ? "bg-gold/15 text-gold"
                          : "bg-muted/15 text-muted"
                    }`}
                  >
                    {ATTEMPT_LABEL[state]}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
      {stats.attempt_count > Math.min(limit, attempts.length) && (
        <p className="text-xs text-muted">يُعرض آخر {Math.min(limit, attempts.length)} محاولات من أصل {stats.attempt_count}.</p>
      )}
    </section>
  );
}
