import { describeError } from "../../lib/errors";
import { answerFeedback, checkAnswer } from "../../lib/quiz";
import { useEffect, useState } from "react";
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
}: Props) {
  const [index, setIndex] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<Record<string, Feedback>>({});
  const act = useAction();

  // Pick the starting question once the questions and progress are known.
  useEffect(() => {
    if (index !== null || learning.loading || questions.length === 0) return;
    const firstOpen = startAtFirstUnanswered
      ? questions.findIndex((q) => !learning.answers.has(q.id))
      : 0;
    setIndex(firstOpen === -1 ? 0 : firstOpen);
  }, [
    index,
    learning.loading,
    learning.answers,
    questions,
    startAtFirstUnanswered,
  ]);

  // Previously answered questions: fetch their explanation again (no state change on the server).
  const current = index !== null ? questions[index] : undefined;
  const prior = current ? learning.answers.get(current.id) : undefined;
  useEffect(() => {
    if (!startAtFirstUnanswered || !current || !prior || feedback[current.id])
      return;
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
      .catch((error) => act.setError(describeError(error)));
    return () => {
      active = false;
    };
    // Only re-run when the displayed question changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, prior?.selected]);

  if (learning.loading) return null;
  if (questions.length === 0)
    return <EmptyState title={emptyTitle} description={emptyText} />;
  if (index === null) return null;

  const answeredCount = questions.filter((q) =>
    learning.answers.has(q.id),
  ).length;
  const fb = current ? feedback[current.id] : undefined;
  const selected =
    fb?.selected ?? (startAtFirstUnanswered ? prior?.selected : null) ?? null;

  const choose = async (i: number) => {
    if (fb || (startAtFirstUnanswered && prior)) return; // one answer per question in study mode
    const result = await act.run(() => learning.submit(current!.id, i));
    if (result)
      setFeedback((f) => ({ ...f, [current!.id]: { selected: i, result } }));
  };

  const finished = index >= questions.length;
  if (finished) {
    return (
      <EmptyState
        title="انتهيت من هذه المجموعة"
        description={`أجبت عن ${answeredCount} من ${questions.length} سؤالاً.`}
        action={
          <ActionButton variant="secondary" onClick={() => setIndex(0)}>
            البدء من جديد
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
          {act.error}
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
            onBookmark={() =>
              learning.toggleBookmark(current.id).catch(() => undefined)
            }
            onChoose={choose}
            disabled={act.busy}
          />

          <nav
            className="flex flex-wrap items-center justify-between gap-3"
            aria-label="التنقل بين الأسئلة"
          >
            <ActionButton
              variant="secondary"
              disabled={index === 0}
              onClick={() => setIndex(index - 1)}
            >
              السابق
            </ActionButton>
            <ActionButton variant="primary" onClick={() => setIndex(index + 1)}>
              {index === questions.length - 1 ? "إنهاء" : "التالي"}
            </ActionButton>
          </nav>
        </div>
        <QuestionGrid
          current={index}
          onSelect={setIndex}
          items={questions.map((question) => {
            const answer = learning.answers.get(question.id);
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
