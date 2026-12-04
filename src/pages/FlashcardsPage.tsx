import { useRef, useState } from "react";
import PageHeader from "../components/PageHeader";
import EmptyState from "../components/EmptyState";
import MedicalExplanation from "../components/quiz/MedicalExplanation";
import {
  ActionButton,
  LoadingBlock,
  Notice,
  inputCls,
} from "../components/admin/ui";
import { useAuth } from "../lib/auth";
import { gradeCard } from "../lib/platform";
import { listPublishedDecks, loadPublishedDeck } from "../lib/catalog";
import { useAsync } from "../lib/useAsync";
import { useAction } from "../lib/useAction";

export default function FlashcardsPage() {
  const { user, ready } = useAuth();
  if (!ready) return <LoadingBlock />;
  return <FlashcardWorkspace key={user?.id ?? "guest"} />;
}

function FlashcardWorkspace() {
  const { user, ready } = useAuth();
  const decks = useAsync(listPublishedDecks, `${ready}|${user?.id}`);
  const [deck, setDeck] = useState("");
  const [flipped, setFlipped] = useState(false);
  const [index, setIndex] = useState(0);
  const [completed, setCompleted] = useState<Set<string>>(new Set());
  const [all, setAll] = useState(false);
  const act = useAction();
  const grading = useRef(false);
  const data = useAsync(
    () => (deck ? loadPublishedDeck(deck, user?.id ?? null) : Promise.resolve(null)),
    `${deck}|${user?.id}`,
  );
  const list =
    data.data?.cards.filter(
      (c) =>
        all ||
        (!completed.has(c.id) &&
          !data.data?.reviews.some(
            (r) =>
              r.card_id === c.id && new Date(r.due_at).getTime() > Date.now(),
          )),
    ) ?? [];
  const card = list[index];
  return (
    <>
      <PageHeader
        title="البطاقات التعليمية"
        description="استرجع المعلومة، اقلب البطاقة، ثم قيّم تذكّرك. مراجعة متباعدة دون خدمات ذكاء اصطناعي."
      />
      {(decks.loading || data.loading) && <LoadingBlock />}
      {(decks.error || data.error) && (
        <Notice tone="error">
          تعذّر تحميل البطاقات.{" "}
          <ActionButton
            onClick={() => {
              decks.reload();
              data.reload();
            }}
          >
            إعادة المحاولة
          </ActionButton>
        </Notice>
      )}
      <label className="mb-6 block space-y-2 text-sm">
        <span>اختر المجموعة</span>
        <select
          className={inputCls}
          value={deck}
          disabled={act.busy || decks.loading}
          onChange={(e) => {
            setDeck(e.target.value);
            setIndex(0);
            setFlipped(false);
            setCompleted(new Set());
          }}
        >
          <option value="">اختر مجموعة للمراجعة</option>
          {decks.data?.map((d) => (
            <option key={d.id} value={d.id}>
              {d.title}
            </option>
          ))}
        </select>
      </label>
      <label className="mb-6 flex items-center gap-3 text-sm">
        <input
          type="checkbox"
          checked={all}
          disabled={act.busy}
          onChange={(e) => {
            setAll(e.target.checked);
            setIndex(0);
            setFlipped(false);
          }}
        />
        عرض جميع البطاقات، بما فيها غير المستحقة
      </label>
      <div className="mb-6">
        <ActionButton disabled={!deck || act.busy || data.loading} onClick={() => { setCompleted(new Set()); setIndex(0); setFlipped(false); data.reload(); }}>تحديث البطاقات المستحقة</ActionButton>
      </div>
      {!user && (
        <p className="mb-6 text-sm text-muted">
          يمكنك تقليب البطاقات كضيف؛ سجل المراجعة المتباعدة يتطلب تسجيل الدخول.
        </p>
      )}
      {act.error && <Notice tone="error">{act.error}</Notice>}
      {!card && !decks.loading && !data.loading && !decks.error && !data.error && (
        <EmptyState
          title={
            list.length
              ? "انتهيت من هذه الجولة"
              : deck
                ? "لا توجد بطاقات مستحقة"
                : "اختر مجموعة لتبدأ"
          }
          description="ستظهر البطاقات المنشورة هنا. يمكنك عرض جميع البطاقات للمذاكرة الحرة."
          action={
            <div className="flex flex-wrap justify-center gap-3">
              {list.length > 0 && (
                <ActionButton
                  onClick={() => {
                    setIndex(0);
                    setFlipped(false);
                  }}
                >
                  مراجعة البطاقات المتبقية
                </ActionButton>
              )}
              {completed.size > 0 && (
                <ActionButton
                  variant="primary"
                  onClick={() => {
                    // Refresh schedules before another round; do not resurrect future-due cards.
                    data.reload();
                    setCompleted(new Set());
                    setAll(true);
                    setIndex(0);
                    setFlipped(false);
                  }}
                >
                  إعادة البطاقات للمذاكرة الحرة
                </ActionButton>
              )}
            </div>
          }
        />
      )}
      {card && !data.loading && !data.error && (
        <section className="mx-auto max-w-3xl space-y-6">
          <p className="text-center text-sm text-muted">
            {index + 1} / {list.length}
          </p>
          <button
            type="button"
            disabled={act.busy}
            aria-label={flipped ? "إظهار وجه البطاقة" : "إظهار الإجابة"}
            aria-pressed={flipped}
            onClick={() => setFlipped((f) => !f)}
            className="glass-panel min-h-72 w-full space-y-6 rounded-3xl p-8 text-start transition hover:border-accent"
          >
            <span className="text-xs font-semibold text-gold">
              {flipped ? "الإجابة · BACK" : "السؤال · FRONT"}
            </span>
            <MedicalExplanation
              text={flipped ? card.back : card.front}
              className="text-xl"
            />
            <span className="block text-center text-xs text-muted">
              اضغط أو استخدم Enter لتقليب البطاقة
            </span>
          </button>
          {flipped && user && (
            <div className="flex flex-wrap justify-center gap-3">
              {[
                "مرة أخرى · ١٠ دقائق",
                "صعبة · يوم",
                "جيدة · تباعد تدريجي",
                "سهلة · تباعد أطول",
              ].map((label, grade) => (
                <ActionButton
                  key={grade}
                  disabled={act.busy || completed.has(card.id)}
                  onClick={async () => {
                    if (grading.current || completed.has(card.id)) return;
                    grading.current = true;
                    const result = await act.run(async () => {
                      await gradeCard(card.id, grade);
                      return true;
                    });
                    grading.current = false;
                    if (result) {
                      setCompleted((s) => new Set([...s, card.id]));
                      if (all) setIndex((i) => i + 1);
                      else setIndex(0);
                      setFlipped(false);
                    }
                  }}
                >
                  {label}
                </ActionButton>
              ))}
            </div>
          )}
          <div className="flex justify-between">
            <ActionButton
              disabled={index === 0 || act.busy}
              onClick={() => {
                setIndex((i) => i - 1);
                setFlipped(false);
              }}
            >
              السابق
            </ActionButton>
            <ActionButton
              disabled={act.busy}
              onClick={() => {
                setIndex((i) => i + 1);
                setFlipped(false);
              }}
            >
              التالي
            </ActionButton>
          </div>
        </section>
      )}
    </>
  );
}
