import QuestionImages from "../../components/quiz/QuestionImages";
import QuestionDetails from "../../components/quiz/QuestionDetails";
import QuestionTools from "../../components/quiz/QuestionTools";
import MedicalExplanation from "../../components/quiz/MedicalExplanation";
import { answerLetter } from "../../lib/typography";
import { Link, useParams } from "react-router-dom";
import Breadcrumbs from "../../components/Breadcrumbs";
import EmptyState from "../../components/EmptyState";
import PageHeader from "../../components/PageHeader";
import { LoadingBlock, Notice, ActionButton } from "../../components/admin/ui";
import { useAuth } from "../../lib/auth";
import { getBank } from "../../lib/catalog";
import { useLearning } from "../../lib/learning";
import { getDeepDive } from "../../lib/quiz";
import { useAsync } from "../../lib/useAsync";
import { useRestartParam } from "../../lib/useRestartParam";
import { useAction } from "../../lib/useAction";

/** Deep Dive: every question with its answer and explanation. Requires sign-in. */
export default function DeepDivePage() {
  const { bankId = "" } = useParams();
  const { ready, user } = useAuth();
  const bank = useAsync(() => getBank(bankId), bankId);
  const items = useAsync(
    () => (user ? getDeepDive(bankId) : Promise.resolve([])),
    `${bankId}|${user?.id ?? "guest"}`,
  );
  const learning = useLearning(bankId);
  const act = useAction();
  useRestartParam();

  const crumbs = [
    { label: "الرئيسية", to: "/" },
    { label: bank.data?.title ?? "…", to: `/banks/${bankId}` },
    { label: "التعمّق" },
  ];

  if (!ready) return <LoadingBlock />;

  if (!user) {
    return (
      <>
        <Breadcrumbs items={crumbs} />
        <EmptyState
          title="التعمّق يتطلب تسجيل الدخول"
          description="سجّل الدخول بحساب Google للاطلاع على جميع الإجابات والشروح في هذا الوضع."
          action={
            <Link
              to="/entry"
              className="inline-flex rounded-full bg-accent px-6 py-3 text-sm font-semibold text-accent-fg shadow-lg shadow-accent/20"
            >
              تسجيل الدخول
            </Link>
          }
        />
      </>
    );
  }

  return (
    <>
      <Breadcrumbs items={crumbs} />
      <PageHeader
        title="وضع التعمّق"
        description="كل سؤال مع إجابته الصحيحة وشرحه، بالترتيب."
        actions={
          <ActionButton
            variant="secondary"
            onClick={() => {
              items.reload();
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            البدء من جديد
          </ActionButton>
        }
      />

      {(items.loading || learning.loading) && <LoadingBlock />}
      {items.error && <Notice tone="error">تعذّر تحميل المحتوى.</Notice>}
      {learning.error && <Notice tone="error">{learning.error}</Notice>}
      {act.error && <Notice tone="error">{act.error}</Notice>}

      {items.data && items.data.length === 0 && (
        <EmptyState
          title="لا توجد أسئلة بعد"
          description="ستظهر الأسئلة هنا عند إضافتها إلى البنك."
        />
      )}

      {items.data && items.data.length > 0 && (
        <ol className="space-y-5">
          {items.data.map((item, i) => (
            <li
              key={item.questionId}
              className="space-y-5 rounded-3xl border border-border bg-surface p-6 shadow-sm animate-fade-up"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-4">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent/10 text-sm font-semibold text-accent">
                    {i + 1}
                  </span>
                  <p
                    dir="auto"
                    className="medical-copy whitespace-pre-line text-lg font-medium leading-loose"
                  >
                    {item.body}
                  </p>
                </div>
                <ActionButton
                  size="sm"
                  variant="secondary"
                  disabled={act.busy || learning.loading}
                  aria-pressed={learning.bookmarks.has(item.questionId)}
                  onClick={() => act.run(async () => { await learning.toggleBookmark(item.questionId); return true; })}
                >
                  {learning.bookmarks.has(item.questionId)
                    ? "★ محفوظ"
                    : "☆ حفظ"}
                </ActionButton>
              </div>
              <ul className="grid gap-2 sm:grid-cols-2">
                {item.choices.map((choice, c) => (
                  <li
                    key={c}
                    dir="auto"
                    className={`medical-copy flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm ${
                      c === item.correctIndex
                        ? "border-emerald-500/60 bg-emerald-500/10"
                        : "border-border text-muted"
                    }`}
                  >
                    <span className="font-semibold">
                      {answerLetter(item.body, c)}
                    </span>
                    <span dir="auto" className="medical-copy flex-1">
                      {choice}
                    </span>
                  </li>
                ))}
              </ul>
              <QuestionImages questionId={item.questionId} />
              {item.explanation && (
                <div className="explanation-panel rounded-xl p-5">
                  <p className="mb-3 text-xs font-semibold text-gold">
                    الشرح والتفسير
                  </p>
                  <MedicalExplanation
                    text={item.explanation}
                    className="leading-loose text-muted"
                  />
                </div>
              )}
              <QuestionDetails questionId={item.questionId} />
              <QuestionTools questionId={item.questionId} />
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
