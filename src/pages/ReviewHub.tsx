import MyReports from "../components/quiz/MyReports";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import PageHeader from "../components/PageHeader";
import EmptyState from "../components/EmptyState";
import QuestionView from "../components/quiz/QuestionView";
import { ActionButton, LoadingBlock, Notice } from "../components/admin/ui";
import { useAuth } from "../lib/auth";
import { loadReviewQueue } from "../lib/learning";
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
  if (!ready) return <LoadingBlock />;
  return <ReviewWorkspace key={user?.id ?? "guest"} />;
}

function ReviewWorkspace() {
  const { user, ready } = useAuth();
  const [filter, setFilter] = useState<keyof typeof filters>("due");
  const [cursors, setCursors] = useState<string[]>([]);
  const after = cursors[cursors.length - 1] ?? null;
  const data = useAsync(
    () => (user ? loadReviewQueue(filter, after) : Promise.resolve([])),
    `${ready}|${user?.id}|${filter}|${after}`,
  );
  const [index, setIndex] = useState(0);
  const [feedback, setFeedback] = useState<
    Record<string, { selected: number; result: AnswerResult }>
  >({});
  const act = useAction();
  const answering = useRef(false);
  const reload = () => { setFeedback({}); setIndex(0); setCursors([]); data.reload(); };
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
          <ActionButton onClick={reload}>إعادة المحاولة</ActionButton>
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
                disabled={act.busy}
                onClick={() => {
                  setFilter(key as keyof typeof filters);
                  setIndex(0);
                  setCursors([]);
                }}
              >
                {label}
              </ActionButton>
            ))}
          </nav>
          <p className="mb-6 text-xs text-muted">
            تُعرض أول ٢٠٠ سؤال من المجموعة المختارة؛ تحديث القائمة يجلب المستحق
            حاليًا. الأسئلة المرتبطة بامتحان مفتوح تظهر بعد تسليمه أو تركه.
          </p>
          <div className="mb-6 flex flex-wrap gap-3">
            <ActionButton disabled={act.busy || data.loading || !cursors.length} onClick={() => { setCursors((s) => s.slice(0, -1)); setIndex(0); }}>الدفعة السابقة</ActionButton>
            <ActionButton disabled={act.busy || data.loading || (data.data?.length ?? 0) < 200} onClick={() => { const last = data.data?.[data.data.length - 1]; if (last) { setCursors((s) => [...s, last.id]); setIndex(0); } }}>الدفعة التالية</ActionButton>
            <ActionButton disabled={act.busy || data.loading} onClick={reload}>تحديث المجموعة</ActionButton>
          </div>
          {act.error && <Notice tone="error">{act.error}</Notice>}
          {!q && !data.loading && !data.error && (
            <EmptyState
              title={list.length ? "انتهت هذه الدفعة" : "لا توجد أسئلة الآن"}
              description={list.length ? "يمكنك تحديث المجموعة؛ تبقى الإجابات المحفوظة في سجلك." : "لا توجد أسئلة متاحة في هذه المجموعة الآن."}
              action={
                <ActionButton
                  variant="primary"
                  onClick={reload}
                >
                  إعادة المراجعة
                </ActionButton>
              }
            />
          )}
          {q && !data.loading && !data.error && (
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
                  if (fb || answering.current) return;
                  answering.current = true;
                  const result = await act.run(() =>
                    checkAnswer(q.id, selected),
                  );
                  answering.current = false;
                  if (result)
                    setFeedback((f) => ({
                      ...f,
                      [q.id]: { selected, result },
                    }));
                }}
              />
              <div className="flex justify-between gap-3">
                <ActionButton
                  disabled={!index || act.busy}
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
                <ActionButton disabled={act.busy} onClick={() => setIndex((i) => i + 1)}>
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
