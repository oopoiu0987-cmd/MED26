import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import PageHeader from "../components/PageHeader";
import EmptyState from "../components/EmptyState";
import { LoadingBlock, Notice, ActionButton } from "../components/admin/ui";
import ProgressBar from "../components/quiz/ProgressBar";
import { useAuth } from "../lib/auth";
import { getBankTaskCatalog, getCompletedBankTasks, getDashboard, setBankTaskCompleted, type BankTask } from "../lib/platform";
import { useAsync } from "../lib/useAsync";
import MobileFeatures from "../components/MobileFeatures";

const link =
  "inline-flex min-h-11 items-center rounded-full border border-border px-5 py-2 text-sm font-semibold hover:border-accent hover:text-accent";

function StudyChecklist({
  banks,
  loading,
  error,
  completed,
  onToggle,
}: {
  banks: BankTask[];
  loading: boolean;
  error: Error | null;
  completed: Record<string, boolean>;
  onToggle: (id: string) => void;
}) {
  const subjects = [...new Set(banks.map((bank) => bank.subjectId))].map((id) => ({
    id,
    title: banks.find((bank) => bank.subjectId === id)?.subjectTitle ?? 'مادة',
    lessons: [...new Set(banks.filter((bank) => bank.subjectId === id).map((bank) => bank.lessonId))].map((lessonId) => ({
      id: lessonId,
      title: banks.find((bank) => bank.lessonId === lessonId)?.lessonTitle ?? 'درس',
      banks: banks.filter((bank) => bank.lessonId === lessonId),
    })),
  }));
  const total = banks.length;
  const done = banks.filter((bank) => completed[bank.id]).length;
  return <section className="glass-panel rounded-3xl p-6" aria-labelledby="study-checklist-title">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 id="study-checklist-title" className="text-lg font-semibold">قائمة مهامي الدراسية</h2><p className="mt-1 text-sm text-muted">كل ما ينشره الإداري يظهر هنا: المادة ← الدرس ← بنك الأسئلة.</p></div>
      <span className="rounded-full bg-accent/10 px-3 py-1 text-sm font-semibold text-accent">{done} / {total} منجز</span>
    </div>
    {loading && <LoadingBlock label="جارٍ تحميل المواد والبنوك…" />}
    {error && <Notice tone="error">تعذّر تحميل قائمة البنوك المنشورة. أعد تحميل الصفحة.</Notice>}
    {!loading && !error && !banks.length && <p className="mt-6 rounded-2xl bg-bg p-5 text-center text-sm text-muted">لا توجد بنوك منشورة بعد. ستظهر هنا تلقائيًا عند إضافة الإداري لها ونشر المادة والدرس والبنك.</p>}
    <div className="mt-5 space-y-4">
      {subjects.map((subject) => <details key={subject.id} open className="rounded-2xl border border-border">
        <summary className="cursor-pointer list-none px-4 py-3 font-semibold hover:text-accent">{subject.title}<span className="ms-2 text-xs text-muted">({subject.lessons.reduce((sum, lesson) => sum + lesson.banks.length, 0)} بنوك)</span></summary>
        <div className="space-y-3 border-t border-border p-3">{subject.lessons.map((lesson) => <div key={lesson.id}><h3 className="px-2 py-2 text-sm font-semibold text-accent">{lesson.title}</h3><div className="overflow-x-auto"><table className="w-full min-w-[620px] text-sm"><thead><tr className="border-b border-border text-start text-xs text-muted"><th className="px-3 py-2 text-start">منجز</th><th className="px-3 py-2 text-start">بنك الأسئلة</th><th className="px-3 py-2 text-start">عدد الأسئلة</th><th className="px-3 py-2 text-start">الإجراء</th></tr></thead><tbody>{lesson.banks.map((bank) => <tr key={bank.id} className="border-b border-border/60 last:border-0"><td className="px-3 py-3"><input type="checkbox" checked={Boolean(completed[bank.id])} onChange={() => onToggle(bank.id)} aria-label={`تحديد ${bank.title} كمكتمل`} className="size-5 accent-accent" /></td><td className={`px-3 py-3 font-medium ${completed[bank.id] ? 'text-muted line-through' : ''}`}>{bank.title}</td><td className="px-3 py-3 text-muted">{bank.questionCount || '—'}</td><td className="px-3 py-3"><Link className="rounded-full border border-border px-3 py-1.5 text-xs font-semibold hover:border-accent hover:text-accent" to={`/banks/${bank.id}`}>فتح البنك</Link></td></tr>)}</tbody></table></div></div>)}</div>
      </details>)}
    </div>
  </section>;
}

export default function DashboardPage() {
  const { user, ready } = useAuth();
  const state = useAsync(
    () => (user ? getDashboard() : Promise.resolve(null)),
    `${ready}|${user?.id}`,
  );
  const d = state.data;
  const catalog = useAsync(getBankTaskCatalog, `bank-task-catalog|${ready}`);
  const completedRemote = useAsync(() => user ? getCompletedBankTasks() : Promise.resolve([]), `completed-bank-tasks|${user?.id ?? 'guest'}`);
  const completedKey = `med26-completed-banks:${user?.id ?? "guest"}`;
  const [completedBanks, setCompletedBanks] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(localStorage.getItem(completedKey) ?? "{}"); } catch { return {}; }
  });
  useEffect(() => {
    try { localStorage.setItem(completedKey, JSON.stringify(completedBanks)); } catch { /* offline/private mode */ }
  }, [completedKey, completedBanks]);
  useEffect(() => {
    if (completedRemote.data) setCompletedBanks(Object.fromEntries(completedRemote.data.map((id) => [id, true])));
  }, [completedRemote.data]);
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
      <MobileFeatures />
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
      <StudyChecklist banks={catalog.data ?? []} loading={catalog.loading} error={catalog.error} completed={completedBanks} onToggle={(id) => { const next = !completedBanks[id]; setCompletedBanks((current) => ({ ...current, [id]: next })); if (user) void setBankTaskCompleted(id, next); }} />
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
