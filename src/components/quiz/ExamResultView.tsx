import type { ReactNode } from "react";
import QuestionImages from "./QuestionImages";
import QuestionDetails from "./QuestionDetails";
import QuestionTools from "./QuestionTools";
import MedicalExplanation from "./MedicalExplanation";
import { answerLetter } from "../../lib/typography";
import { Link } from "react-router-dom";
import type { ScoredResult } from "../../lib/quiz";
import { ActionButton } from "../admin/ui";

interface Props {
  result: ScoredResult;
  onRestart: () => void;
  backTo: string;
  /** Attempt history shown below the score. */
  history?: ReactNode;
}

/** Final exam report: score, then every question with the chosen answer, the correct answer and the explanation. */
export default function ExamResultView({ result, onRestart, backTo, history }: Props) {
  const pct =
    result.total > 0 ? Math.round((result.score / result.total) * 100) : 0;
  const unanswered = result.items.filter((i) => i.selected === null).length;

  return (
    <div className="space-y-8">
      <section className="animate-fade-up rounded-3xl border border-border bg-surface p-8 text-center shadow-sm">
        <p className="text-sm font-medium text-muted">نتيجة الامتحان</p>
        <p className="mt-2 text-6xl font-bold tabular-nums text-accent sm:text-7xl">
          {pct}%
        </p>
        <p className="mt-3 text-muted">
          {result.score} إجابة صحيحة من {result.total}
          {unanswered > 0 && ` · ${unanswered} بدون إجابة`}
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <ActionButton variant="primary" onClick={onRestart}>
            إعادة الاختبار
          </ActionButton>
          <Link
            to={backTo}
            className="inline-flex items-center rounded-full border border-border px-5 py-2.5 text-sm font-semibold transition hover:border-accent/60 hover:text-accent"
          >
            العودة إلى البنك
          </Link>
        </div>
      </section>

      <section className="glass-panel space-y-3 rounded-3xl p-6">
        <h2 className="font-semibold">أداء المحاضرات</h2>
        {[...new Set(result.items.map((i) => i.topic ?? "المجموعة"))].map(
          (topic) => {
            const items = result.items.filter(
              (i) => (i.topic ?? "المجموعة") === topic,
            );
            return (
              <p key={topic} className="text-sm">
                {topic} · {items.filter((i) => i.isCorrect).length} /{" "}
                {items.length} ·{" "}
                {Math.round(
                  (items.filter((i) => i.isCorrect).length / items.length) *
                    100,
                )}
                %
              </p>
            );
          },
        )}
      </section>
      {history && (
        <section aria-label="سجل المحاولات" className="rounded-3xl border border-border bg-surface p-6 shadow-sm">
          <h2 className="mb-4 text-lg font-semibold">سجل المحاولات</h2>
          {history}
        </section>
      )}
      <ol className="space-y-4">
        {result.items.map((item, i) => {
          const skipped = item.selected === null;
          return (
            <li
              key={item.questionId}
              className="space-y-4 rounded-3xl border border-border bg-surface p-5 shadow-sm sm:p-6"
            >
              <div className="flex items-start gap-4">
                <span
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-semibold ${
                    skipped
                      ? "bg-muted/15 text-muted"
                      : item.isCorrect
                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                        : "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {i + 1}
                </span>
                <p
                  dir="auto"
                  className="medical-copy whitespace-pre-line font-medium leading-loose"
                >
                  {item.body}
                </p>
              </div>
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
                <div className="rounded-2xl bg-bg px-4 py-3">
                  <dt className="text-xs text-muted">إجابتك</dt>
                  <dd dir="auto" className="medical-copy mt-1">
                    {skipped
                      ? "لم تُجب"
                      : `${answerLetter(item.body, item.selected!)} ${item.choices[item.selected!]}`}
                  </dd>
                </div>
                <div className="rounded-2xl bg-bg px-4 py-3">
                  <dt className="text-xs text-muted">الإجابة الصحيحة</dt>
                  <dd dir="auto" className="medical-copy mt-1 text-accent">
                    {answerLetter(item.body, item.correctIndex)}{" "}
                    {item.choices[item.correctIndex]}
                  </dd>
                </div>
              </dl>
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
          );
        })}
      </ol>
    </div>
  );
}
