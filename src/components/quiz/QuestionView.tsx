import type { AnswerResult } from '../../lib/quiz';

const LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي'];

interface Props {
  index: number;
  total: number;
  body: string;
  choices: string[];
  /** Chosen option (exam: always shown; study: shown with feedback). */
  selected: number | null;
  /** Feedback result; null while the question is unanswered or in exam mode. */
  result: AnswerResult | null;
  showFeedback: boolean;
  bookmarked?: boolean;
  onBookmark?: () => void;
  onChoose: (i: number) => void;
  disabled?: boolean;
}

/** One question with its choices. Study mode colours the answer; exam mode only marks the selection. */
export default function QuestionView({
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
}: Props) {
  const locked = disabled || (showFeedback && result !== null);

  const choiceClass = (i: number) => {
    const base =
      'group flex w-full items-start gap-4 rounded-2xl border px-4 py-4 text-start transition duration-200 disabled:cursor-default';
    if (showFeedback && result) {
      if (i === result.correctIndex) return `${base} border-emerald-500/60 bg-emerald-500/10`;
      if (i === selected) return `${base} border-rose-500/60 bg-rose-500/10`;
      return `${base} border-border bg-surface opacity-60`;
    }
    if (selected === i) return `${base} border-accent bg-accent/10 ring-2 ring-accent/30`;
    return `${base} border-border bg-surface hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-md`;
  };

  return (
    <article className="space-y-6 animate-fade-up">
      <header className="flex items-center justify-between gap-4 text-sm text-muted">
        <span className="font-medium tabular-nums">
          السؤال <span className="text-fg">{index + 1}</span> من {total}
        </span>
        {onBookmark && (
          <button
            type="button"
            onClick={onBookmark}
            aria-pressed={Boolean(bookmarked)}
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
              bookmarked ? 'border-gold/50 bg-gold/10 text-gold' : 'border-border hover:text-fg'
            }`}
          >
            <span aria-hidden="true">{bookmarked ? '★' : '☆'}</span>
            {bookmarked ? 'محفوظ' : 'حفظ'}
          </button>
        )}
      </header>

      <p className="whitespace-pre-line text-balance text-xl font-medium leading-[2] sm:text-2xl">{body}</p>

      <ul className="grid gap-3" role="list">
        {choices.map((choice, i) => (
          <li key={i}>
            <button
              type="button"
              disabled={locked}
              aria-pressed={selected === i}
              onClick={() => onChoose(i)}
              className={choiceClass(i)}
            >
              <span
                className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-border bg-bg text-sm font-semibold"
                aria-hidden="true"
              >
                {LETTERS[i] ?? i + 1}
              </span>
              <span className="pt-1 leading-relaxed">{choice}</span>
            </button>
          </li>
        ))}
      </ul>

      {showFeedback && result && (
        <div role="status" className="space-y-3 rounded-2xl border border-border bg-surface p-5 animate-fade-up">
          <p className={`font-semibold ${result.isCorrect ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
            {result.isCorrect ? 'إجابة صحيحة' : 'إجابة غير صحيحة'}
          </p>
          {result.explanation && (
            <div>
              <p className="mb-1 text-sm font-semibold text-gold">الشرح</p>
              <p className="whitespace-pre-line leading-loose text-muted">{result.explanation}</p>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
