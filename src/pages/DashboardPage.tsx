import { Link } from "react-router-dom";
import PageHeader from "../components/PageHeader";
import EmptyState from "../components/EmptyState";
import { LoadingBlock, Notice, ActionButton } from "../components/admin/ui";
import ProgressBar from "../components/quiz/ProgressBar";
import { useAuth } from "../lib/auth";
import { getDashboard } from "../lib/platform";
import { useAsync } from "../lib/useAsync";

const link =
  "inline-flex min-h-11 items-center rounded-full border border-border px-5 py-2 text-sm font-semibold hover:border-accent hover:text-accent";
export default function DashboardPage() {
  const { user, ready } = useAuth();
  const state = useAsync(
    () => (user ? getDashboard() : Promise.resolve(null)),
    `${ready}|${user?.id}`,
  );
  const d = state.data;
  const courses = d
    ? [...new Set(d.topics.map((t) => t.subject_id))].map((id) => {
        const ts = d.topics.filter((t) => t.subject_id === id);
        return {
          id,
          title: ts[0].subject_title,
          answered: ts.reduce((n, t) => n + t.answered, 0),
          correct: ts.reduce((n, t) => n + t.correct, 0),
        };
      })
    : [];
  const ranked =
    d?.topics
      .filter((t) => t.answered >= 3)
      .sort((a, b) => a.correct / a.answered - b.correct / b.answered) ?? [];
  return (
    <>
      <PageHeader
        title="مساحتك الدراسية"
        description="خطوات صغيرة، معرفة راسخة. تابع تقدّمك وخطّط لمراجعتك القادمة."
      />
      <nav className="mb-8 flex flex-wrap gap-3" aria-label="أدوات التعلم">
        <Link className={link} to="/review">
          المراجعة الذكية
        </Link>
        <Link className={link} to="/flashcards">
          البطاقات التعليمية
        </Link>
        <Link className={link} to="/simulator">
          محاكي الامتحان
        </Link>
        <Link className={link} to="/focus">
          غرف المذاكرة
        </Link>
        <Link className={link} to="/academy">
          MED26 Academy
        </Link>
      </nav>
      {!ready || state.loading ? (
        <LoadingBlock />
      ) : !user ? (
        <EmptyState
          title="رحلتك تبدأ من هنا"
          description="سجّل الدخول لحفظ تقدمك وإظهار إحصاءاتك الفعلية. تقدم الضيف يبقى في هذا المتصفح."
          action={
            <Link className={link} to="/entry">
              تسجيل الدخول
            </Link>
          }
        />
      ) : null}
      {state.error && (
        <Notice tone="error">
          <span>تعذّر تحميل إحصاءاتك. </span>
          <ActionButton onClick={state.reload}>إعادة المحاولة</ActionButton>
        </Notice>
      )}
      {d && (
        <div className="space-y-8">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["أسئلة أجبت عنها", d.answered],
              [
                "الدقة الإجمالية",
                d.answered
                  ? `${Math.round((d.correct / d.answered) * 100)}%`
                  : "—",
              ],
              [
                "إجابات صحيحة / خاطئة",
                `${d.correct} / ${d.answered - d.correct}`,
              ],
              ["أيام متتالية", d.streak],
            ].map(([label, value]) => (
              <section key={label} className="glass-panel rounded-3xl p-5">
                <p className="text-xs text-muted">{label}</p>
                <p
                  dir="ltr"
                  className="mt-3 text-start text-3xl font-semibold tabular-nums text-accent"
                >
                  {value}
                </p>
              </section>
            ))}
          </div>
          <p className="text-xs text-muted">
            الإجمالي والدقة يعكسان آخر إجابة لكل سؤال متاح، ولا يتكرران عند فتح
            الشرح.
          </p>
          {d.continue && (
            <section className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded-3xl p-6">
              <div>
                <h2 className="font-semibold">أكمل من حيث توقفت</h2>
                <p className="mt-2 text-sm text-muted">
                  {d.continue.bank_title}
                </p>
              </div>
              <Link className={link} to={`/banks/${d.continue.bank_id}/study`}>
                متابعة الدراسة
              </Link>
            </section>
          )}
          {!d.answered && (
            <EmptyState
              title="صفحة جديدة للمعرفة"
              description="ابدأ أول مجموعة أسئلة لتظهر نقاط قوتك والمواضيع التي تحتاج إلى مراجعة."
              action={
                <Link className={link} to="/subjects">
                  استكشف المواد
                </Link>
              }
            />
          )}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="glass-panel rounded-3xl p-6">
              <h2 className="mb-6 font-semibold">نشاط آخر سبعة أيام</h2>
              <div
                className="flex h-44 items-end justify-between gap-2"
                role="img"
                aria-label="عدد الإجابات اليومية منذ تفعيل التحديث"
              >
                {Array.from({ length: 7 }, (_, i) => {
                  const day = new Date();
                  day.setDate(day.getDate() - 6 + i);
                  const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
                  const row = d.weekly.find((x) => x.day === key);
                  const count = row?.answered ?? 0;
                  const max = Math.max(1, ...d.weekly.map((x) => x.answered));
                  return (
                    <div
                      key={key}
                      className="flex h-full flex-1 flex-col justify-end gap-2 text-center text-xs"
                    >
                      <span className="tabular-nums text-muted">{count}</span>
                      <div
                        className="rounded-t-lg bg-accent/70"
                        style={{ height: Math.max(2, (count / max) * 100) }}
                      />
                      <span>
                        {day.toLocaleDateString("ar", { weekday: "short" })}
                      </span>
                    </div>
                  );
                })}
              </div>
              <p className="mt-5 text-xs text-muted">
                يشمل كل إجابة مسجّلة منذ تفعيل التحديث. لا تُستنتج محاولات سابقة
                غير محفوظة.
              </p>
            </section>
            <section className="glass-panel space-y-5 rounded-3xl p-6">
              <h2 className="font-semibold">أداء المواد</h2>
              {courses.length ? (
                courses.map((c) => (
                  <div key={c.id}>
                    <Link
                      to={`/subjects/${c.id}`}
                      className="text-sm font-medium hover:text-accent"
                    >
                      {c.title}
                    </Link>
                    <ProgressBar
                      value={c.correct}
                      max={c.answered}
                      label={
                        c.answered
                          ? `الدقة · ${c.answered} إجابة`
                          : "لم تبدأ بعد"
                      }
                    />
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted">ستظهر موادك المنشورة هنا.</p>
              )}
            </section>
          </div>
          <section className="glass-panel rounded-3xl p-6">
            <h2 className="mb-5 font-semibold">تقدّم المحاضرات</h2>
            <div className="grid gap-5 sm:grid-cols-2">
              {d.topics.map((t) => (
                <div key={t.lesson_id}>
                  <Link
                    className="text-sm hover:text-accent"
                    to={`/subjects/${t.subject_id}/lessons/${t.lesson_id}`}
                  >
                    {t.lesson_title}
                  </Link>
                  <ProgressBar
                    value={t.answered}
                    max={t.total}
                    label={`${t.answered} / ${t.total}`}
                  />
                </div>
              ))}
            </div>
          </section>
          <div className="grid gap-6 sm:grid-cols-2">
            <section className="glass-panel space-y-3 rounded-3xl p-6">
              <h2 className="font-semibold">مراجعتك القادمة</h2>
              <p className="text-sm text-muted">
                {d.due} سؤالاً مستحقاً للمراجعة.
              </p>
              {ranked.slice(0, 3).map((t) => (
                <p key={t.lesson_id} className="text-sm">
                  {t.lesson_title} ·{" "}
                  {Math.round((t.correct / t.answered) * 100)}%
                </p>
              ))}
              <p className="text-xs text-muted">
                تُرتّب التوصيات حسب الدقة بعد ثلاث إجابات على الأقل في المحاضرة.
              </p>
              <Link className={link} to="/review">
                ابدأ المراجعة
              </Link>
            </section>
            <section className="glass-panel space-y-3 rounded-3xl p-6">
              <h2 className="font-semibold">نقاط قوتك</h2>
              {ranked
                .filter((t) => t.correct / t.answered >= 0.8)
                .reverse()
                .slice(0, 3)
                .map((t) => (
                  <p key={t.lesson_id} className="text-sm">
                    {t.lesson_title} ·{" "}
                    {Math.round((t.correct / t.answered) * 100)}%
                  </p>
                ))}
              {!ranked.some((t) => t.correct / t.answered >= 0.8) && (
                <p className="text-sm text-muted">
                  ستظهر هنا المحاضرات التي تحقق فيها دقة ٨٠٪ أو أكثر، بعد ثلاث
                  إجابات على الأقل.
                </p>
              )}
            </section>
          </div>
          <section className="glass-panel rounded-3xl p-6">
            <h2 className="mb-4 font-semibold">آخر نشاط</h2>
            <ul className="space-y-3">
              {d.recent.map((r) => (
                <li key={r.question_id} className="border-b border-border pb-3">
                  <Link
                    to={`/banks/${r.bank_id}/study`}
                    className="text-sm hover:text-accent"
                  >
                    {r.bank_title}
                  </Link>
                  <p dir="auto" className="mt-1 truncate text-sm text-muted">
                    {r.body}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {r.is_correct ? "صحيحة" : "للمراجعة"} ·{" "}
                    {new Date(r.answered_at).toLocaleString("ar")}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </>
  );
}
