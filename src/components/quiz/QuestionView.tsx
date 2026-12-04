import QuestionImages from "./QuestionImages";
import QuestionDetails from "./QuestionDetails";
import QuestionTools from "./QuestionTools";
import MedicalExplanation from "./MedicalExplanation";
import type { AnswerResult } from "../../lib/quiz";
import MedicalIcon from "../MedicalIcon";
import { answerLetter } from "../../lib/typography";
import { Link } from "react-router-dom";

interface Props {
  questionId?: string;
  index: number;
  total: number;
  body: string;
  choices: string[];
  selected: number | null;
  result: AnswerResult | null;
  showFeedback: boolean;
  bookmarked?: boolean;
  onBookmark?: () => void;
  onChoose: (i: number) => void;
  disabled?: boolean;
  allowAiExplain?: boolean;
}

/** Shared question surface: feedback remains hidden throughout an active exam. */
export default function QuestionView({
  questionId,
  index,
  total,
  body,
  choices,
  selected,
  result,
  showFeedback,
  bookmarked,
  onBookmark,
  onChoose,
  disabled,
  allowAiExplain = false,
}: Props) {
  const locked = disabled || (showFeedback && result !== null);
  return (
    <article
      className="question-surface space-y-7"
      aria-busy={Boolean(disabled)}
    >
      <header className="flex items-center justify-between gap-4 border-b border-border pb-5 text-xs text-muted">
        <span className="font-medium tabular-nums">
          السؤال{" "}
          <span className="mx-1 text-base text-fg">
            {String(index + 1).padStart(2, "0")}
          </span>{" "}
          / {total}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {allowAiExplain && questionId && (
            <Link to={`/ai/question/${questionId}`} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-accent/40 bg-accent/10 px-3 text-xs font-semibold text-accent transition hover:bg-accent/15">
              <span aria-hidden="true">✦</span>
              شرح الإجابة
            </Link>
          )}
          {onBookmark && (
            <button
              type="button"
              onClick={onBookmark}
              aria-pressed={Boolean(bookmarked)}
              className={`inline-flex min-h-10 items-center gap-2 rounded-xl border px-3 text-xs font-medium transition ${bookmarked ? "border-accent/50 bg-accent/10 text-accent" : "border-border hover:border-accent/50 hover:text-fg"}`}
            >
              <MedicalIcon kind="bookmark" className="h-4 w-4" />
              {bookmarked ? "محفوظ" : "حفظ السؤال"}
            </button>
          )}
        </div>
      </header>
      <p
        dir="auto"
        className="medical-copy whitespace-pre-line text-xl font-medium sm:text-[23px]"
      >
        {body}
      </p>
      {questionId && <QuestionImages questionId={questionId} />}
      <ul className="grid gap-3" role="list">
        {choices.map((choice, i) => {
          const correct = showFeedback && result && i === result.correctIndex;
          const wrong = showFeedback && result && i === selected && !correct;
          const active = selected === i;
          const state = correct
            ? "border-emerald-600/60 bg-emerald-500/[0.07]"
            : wrong
              ? "border-rose-600/60 bg-rose-500/[0.07]"
              : active
                ? "border-accent bg-accent/[0.07] ring-1 ring-accent/30"
                : "border-border bg-bg/40 enabled:hover:border-accent/60 enabled:hover:bg-accent/[0.04]";
          return (
            <li key={i}>
              <button
                type="button"
                dir="auto"
                disabled={locked}
                aria-pressed={active}
                onClick={() => onChoose(i)}
                className={`medical-copy flex w-full items-start gap-4 rounded-xl border p-4 text-base transition duration-150 disabled:cursor-default ${state}`}
              >
                <span
                  aria-hidden="true"
                  className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg border text-xs font-semibold ${active || correct ? "border-accent/30 bg-accent/10 text-accent" : "border-border text-muted"}`}
                >
                  {answerLetter(body, i)}
                </span>
                <span className="min-w-0 flex-1">{choice}</span>
                {(correct || wrong) && (
                  <span
                    className={`flex items-center gap-1 self-center text-xs ${correct ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}`}
                  >
                    <MedicalIcon
                      kind={correct ? "check" : "close"}
                      className="h-4 w-4 shrink-0"
                    />
                    <span className="sr-only">
                      {correct ? "الإجابة الصحيحة" : "إجابتك غير صحيحة"}
                    </span>
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {showFeedback && result && (
        <section
          role="status"
          className="explanation-panel space-y-4 rounded-xl p-5 sm:p-6"
        >
          <p
            className={`flex items-center gap-2 text-sm font-semibold ${result.isCorrect ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}`}
          >
            <MedicalIcon kind={result.isCorrect ? "check" : "close"} />
            {result.isCorrect ? "إجابة صحيحة" : "إجابة غير صحيحة"}
          </p>
          {result.explanation && (
            <div className="border-t border-border pt-4">
              <h2 className="mb-3 text-xs font-semibold text-gold">
                الشرح والتفسير
              </h2>
              <MedicalExplanation
                text={result.explanation}
                className="text-base text-fg/85"
              />
            </div>
          )}
          {questionId && <QuestionDetails questionId={questionId} />}
        </section>
      )}
      {questionId && <QuestionTools questionId={questionId} />}
    </article>
  );
}
