interface Props {
  items: { id: string; state: 'unanswered' | 'answered' | 'correct' | 'incorrect' }[];
  current: number;
  onSelect: (index: number) => void;
}
const labels = { unanswered: 'بدون إجابة', answered: 'مُجاب', correct: 'صحيحة', incorrect: 'غير صحيحة' };
const styles = {
  unanswered: 'border-border text-muted hover:border-accent',
  answered: 'border-accent/40 bg-accent/10 text-accent',
  correct: 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  incorrect: 'border-rose-500/50 bg-rose-500/10 text-rose-700 dark:text-rose-300',
};
export default function QuestionGrid({ items, current, onSelect }: Props) {
  return (
    <aside aria-label="قائمة الأسئلة" className="glass-panel space-y-4 self-start rounded-3xl p-5 lg:sticky lg:top-44">
      <h2 className="text-sm font-semibold">خريطة الأسئلة</h2>
      <p className="text-xs leading-relaxed text-muted">انتقل مباشرة إلى أي سؤال.</p>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-2">
        {items.map((item, i) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(i)}
            aria-label={`السؤال ${i + 1} — ${labels[item.state]}`}
            aria-current={current === i ? 'step' : undefined}
            className={`min-h-11 rounded-xl border text-sm font-semibold tabular-nums transition ${styles[item.state]} ${current === i ? 'ring-2 ring-accent ring-offset-2 ring-offset-bg' : ''}`}
          >
            {i + 1}
            <span aria-hidden="true" className="ms-0.5 text-[10px]">
              {item.state === 'correct' ? '✓' : item.state === 'incorrect' ? '×' : ''}
            </span>
          </button>
        ))}
      </div>
      <p className="border-t border-border pt-3 text-xs text-muted">
        {items.filter((item) => item.state !== 'unanswered').length} / {items.length} مُجاب
      </p>
    </aside>
  );
}
