import MyReports from "../components/quiz/MyReports";
import { useState } from "react";
import { Link } from "react-router-dom";
import PageHeader from "../components/PageHeader";
import EmptyState from "../components/EmptyState";
import QuestionView from "../components/quiz/QuestionView";
import { ActionButton, LoadingBlock, Notice } from "../components/admin/ui";
import { useAuth } from "../lib/auth";
import { getReviewQueue } from "../lib/platform";
import { checkAnswer, type AnswerResult } from "../lib/quiz";
import { useAsync } from "../lib/useAsync";
import { useAction } from "../lib/useAction";

const filters = {
  due: "المستحقة",
  wrong: "دفتر الأخطاء",
  saved: "المحفوظة",
  difficult: "الصعبة",
} as const;
export default function ReviewHub() {
  const { user, ready } = useAuth();
  const data = useAsync(
    () => (user ? getReviewQueue() : Promise.resolve([])),
    `${ready}|${user?.id}`,
  );
  const [filter, setFilter] = useState<keyof typeof filters>("due");
  const [index, setIndex] = useState(0);
  const [feedback, setFeedback] = useState<
    Record<string, { selected: number; result: AnswerResult }>
  >({});
  const act = useAction();
  const list = data.data?.filter((q) => q[filter]) ?? [];
  const q = list[index];
  const fb = q ? feedback[q.id] : null;
  return (
    <>
      <PageHeader
        title="المراجعة الذكية"
        description="أخطاؤك ومحفوظاتك في مكان واحد. الإجابات الصحيحة تُباعد المراجعات، والخاطئة تعود بعد عشر دقائق."
      />
      {!ready || data.loading ? (
        <LoadingBlock />
      ) : !user ? (
        <EmptyState
          title="احفظ مراجعتك في حسابك"
          description="سجّل الدخول لمراجعة تقدمك عبر كل المواد."
          action={<Link to="/entry">تسجيل الدخول</Link>}
        />
      ) : null}
      {data.error && (
        <Notice tone="error">
          تعذّر تحميل قائمة المراجعة.{" "}
          <ActionButton onClick={data.reload}>إعادة المحاولة</ActionButton>
        </Notice>
      )}
      {user && (
        <>
          <MyReports />
          <nav
            className="mb-6 flex flex-wrap gap-2"
            aria-label="مجموعات المراجعة"
          >
            {Object.entries(filters).map(([key, label]) => (
              <ActionButton
                key={key}
                variant={filter === key ? "primary" : "secondary"}
                aria-pressed={filter === key}
                onClick={() => {
                  setFilter(key as keyof typeof filters);
                  setIndex(0);
                }}
              >
                {label} (
                {data.data?.filter((q) => q[key as keyof typeof filters])
                  .length ?? 0}
                )
              </ActionButton>
            ))}
          </nav>
          <p className="mb-6 text-xs text-muted">
            تُعرض أول ٢٠٠ بطاقة أولوية؛ تحديث القائمة يجلب الدفعة التالية بعد
            المراجعة.
          </p>
          {act.error && <Notice tone="error">{act.error}</Notice>}
          {!q && !data.loading && !data.error && (
            <EmptyState
              title="مراجعتك مكتملة"
              description="لا توجد أسئلة في هذه المجموعة الآن."
              action={
                <ActionButton
                  variant="primary"
                  onClick={() => {
                    // Start a new review round with a fresh queue; saved answers stay in history.
                    setFeedback({});
                    setIndex(0);
                    data.reload();
                  }}
                >
                  إعادة المراجعة
                </ActionButton>
              }
            />
          )}
          {q && (
            <div className="space-y-5">
              <QuestionView
                key={q.id}
                questionId={q.id}
                index={index}
                total={list.length}
                body={q.body}
                choices={q.choices}
                selected={fb?.selected ?? null}
                result={fb?.result ?? null}
                showFeedback
                disabled={act.busy}
                allowAiExplain
                onChoose={async (selected) => {
                  if (fb) return;
                  const result = await act.run(() =>
                    checkAnswer(q.id, selected),
                  );
                  if (result)
                    setFeedback((f) => ({
                      ...f,
                      [q.id]: { selected, result },
                    }));
                }}
              />
              <div className="flex justify-between gap-3">
                <ActionButton
                  disabled={!index}
                  onClick={() => setIndex((i) => i - 1)}
                >
                  السابق
                </ActionButton>
                <Link
                  className="p-3 text-sm text-accent"
                  to={`/banks/${q.bankId}`}
                >
                  فتح البنك
                </Link>
                <ActionButton onClick={() => setIndex((i) => i + 1)}>
                  التالي
                </ActionButton>
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
