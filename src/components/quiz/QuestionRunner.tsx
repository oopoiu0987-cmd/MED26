import { describeError } from "../../lib/errors";
import { answerFeedback, checkAnswer } from "../../lib/quiz";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import QuestionGrid from "./QuestionGrid";
import ProgressBar from "./ProgressBar";
import QuestionView from "./QuestionView";
import EmptyState from "../EmptyState";
import { ActionButton, Notice } from "../admin/ui";
import type { LearningState } from "../../lib/learning";
import type { AnswerResult, PublicQuestion } from "../../lib/quiz";
import { useAction } from "../../lib/useAction";

interface Feedback {
  selected: number;
  result: AnswerResult;
}

interface Props {
  questions: PublicQuestion[];
  learning: LearningState;
  emptyTitle: string;
  emptyText: string;
  /** Start at the first unanswered question (study) or the first question (review). */
  startAtFirstUnanswered?: boolean;
  /** Label for the restart button on the completion screen. */
  restartLabel?: string;
  /** Start a new session that ignores earlier answers (opened from a "البدء من جديد" link). */
  freshStart?: boolean;
  /** Optional link used when study feedback is blocked by an open exam. */
  openExamLink?: string;
}

/**
 * Study-style runner: one question at a time, instant feedback and explanation.
 * Used by Study Mode and by Review Mode with a filtered list.
 */
export default function QuestionRunner({
  questions,
  learning,
  emptyTitle,
  emptyText,
  startAtFirstUnanswered = true,
  restartLabel = "البدء من جديد",
  freshStart = false,
  openExamLink,
}: Props) {
  const [index, setIndex] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<Record<string, Feedback>>({});
  // A fresh session ignores earlier answers: they are shown as history, not as locked answers.
  const [fresh, setFresh] = useState(freshStart);
  const writeLock = useRef(false);
  const sessionVersion = useRef(0);
  const lockPrior = startAtFirstUnanswered && !fresh;
  const act = useAction();

  const resetStudy = () => {
    sessionVersion.current += 1;
    setFeedback({});
    setFresh(true);
    setIndex(0);
    act.setError(null);
  };

  // Pick the starting question once the questions and progress are known.
  useEffect(() => {
    if (index !== null || learning.loading || questions.length === 0) return;
    const firstOpen =
      startAtFirstUnanswered && !fresh
        ? questions.findIndex((q) => !learning.answers.has(q.id))
        : 0;
    setIndex(firstOpen === -1 ? 0 : firstOpen);
  }, [
    index,
    learning.loading,
    learning.answers,
    questions,
    startAtFirstUnanswered,
    fresh,
  ]);

  // Previously answered questions: fetch their explanation again (no state change on the server).
  const current = index !== null ? questions[index] : undefined;
  const prior = current ? learning.answers.get(current.id) : undefined;
  useEffect(() => {
    if (!lockPrior || !current || !prior || feedback[current.id]) return;
    let active = true;
    (learning.registered
      ? answerFeedback(current.id)
      : checkAnswer(current.id, prior.selected)
    )
      .then((result) => {
        if (active)
          setFeedback((f) => ({
            ...f,
            [current.id]: { selected: prior.selected, result },
          }));
      })
      .catch((error) => { if (active) act.setError(describeError(error)); });
    return () => {
      active = false;
    };
    // Only re-run when the displayed question changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, prior?.selected, lockPrior]);

  if (learning.loading) return null;
  if (questions.length === 0)
    return <EmptyState title={emptyTitle} description={emptyText} />;
  if (index === null) return null;

  const answeredCount = questions.filter((q) => lockPrior ? learning.answers.has(q.id) : Boolean(feedback[q.id])).length;
  const fb = current ? feedback[current.id] : undefined;
  const selected = fb?.selected ?? (lockPrior ? prior?.selected : null) ?? null;

  const restart = () => resetStudy();

  const choose = async (i: number) => {
    if (!current || fb || (lockPrior && prior) || writeLock.current) return;
    writeLock.current = true;
    const questionId = current.id;
    const version = sessionVersion.current;
    try {
      const result = await act.run(() => learning.submit(questionId, i));
      if (result && version === sessionVersion.current)
        setFeedback((f) => ({ ...f, [questionId]: { selected: i, result } }));
    } finally { writeLock.current = false; }
  };

  const finished = index >= questions.length;
  if (finished) {
    return (
      <EmptyState
        title="انتهيت من هذه المجموعة"
        description={`أجبت عن ${answeredCount} من ${questions.length} سؤالاً.`}
        action={
          <ActionButton variant="primary" onClick={restart}>
            {restartLabel}
          </ActionButton>
        }
      />
    );
  }

  if (!current) return null;
  return (
    <div className="space-y-8">
      <div className="quiz-sticky">
        <ProgressBar
          value={answeredCount}
          max={questions.length}
          label="التقدم"
        />
      </div>
      {act.error && (
        <Notice tone="error">
          <div className="flex flex-wrap items-center gap-3">
            <span>{act.error}</span>
            {openExamLink && act.error.includes("امتحان مفتوح") && (
              <Link
                to={openExamLink}
                className="rounded-full border border-accent/40 px-4 py-2 text-xs font-semibold text-accent hover:bg-accent/10"
              >
                متابعة الامتحان المفتوح
              </Link>
            )}
          </div>
          {prior && (
            <ActionButton
              disabled={act.busy}
              onClick={async () => {
                const result = await act.run(() =>
                  learning.registered
                    ? answerFeedback(current.id)
                    : checkAnswer(current.id, prior.selected),
                );
                if (result)
                  setFeedback((f) => ({
                    ...f,
                    [current.id]: { selected: prior.selected, result },
                  }));
              }}
            >
              إعادة تحميل الشرح
            </ActionButton>
          )}
        </Notice>
      )}
      {learning.error && <Notice tone="error">{learning.error}</Notice>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="min-w-0 space-y-6">
          <QuestionView
            key={current.id}
            questionId={current.id}
            index={index}
            total={questions.length}
            body={current.body}
            choices={current.choices}
            selected={selected}
            result={fb?.result ?? null}
            showFeedback
            bookmarked={learning.bookmarks.has(current.id)}
            onBookmark={act.busy ? undefined : async () => {
              if (writeLock.current) return;
              writeLock.current = true;
              try { await act.run(async () => { await learning.toggleBookmark(current.id); return true; }); }
              finally { writeLock.current = false; }
            }}
            onChoose={choose}
            disabled={act.busy}
            allowAiExplain
          />

          <nav
            className="flex flex-wrap items-center justify-between gap-3"
            aria-label="التنقل بين الأسئلة"
          >
            <ActionButton
              variant="secondary"
              disabled={index === 0 || act.busy}
              onClick={() => setIndex(index - 1)}
            >
              السابق
            </ActionButton>
            <ActionButton variant="primary" disabled={act.busy} onClick={() => setIndex(index + 1)}>
              {index === questions.length - 1 ? "إنهاء" : "التالي"}
            </ActionButton>
          </nav>
        </div>
        <QuestionGrid
          current={index}
          onSelect={(next) => { if (!writeLock.current) setIndex(next); }}
          items={questions.map((question) => {
            const answer = lockPrior ? learning.answers.get(question.id) : feedback[question.id]?.result;
            return {
              id: question.id,
              state: answer
                ? answer.isCorrect
                  ? "correct"
                  : "incorrect"
                : "unanswered",
            };
          })}
        />
      </div>
    </div>
  );
}
