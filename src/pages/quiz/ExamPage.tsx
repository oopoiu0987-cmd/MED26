import { examBankIds, examConfiguration, examOptions, ExamSaveQueue } from "../../lib/examRules";
import { platformClient } from "../../lib/platform";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import Breadcrumbs from "../../components/Breadcrumbs";
import ConfirmDialog from "../../components/ConfirmDialog";
import ExamResultView from "../../components/quiz/ExamResultView";
import ExamHistory from "../../components/quiz/ExamHistory";
import { useRestartParam } from "../../lib/useRestartParam";
import ProgressBar from "../../components/quiz/ProgressBar";
import QuestionView from "../../components/quiz/QuestionView";
import { ActionButton, LoadingBlock, Notice } from "../../components/admin/ui";
import { getBank } from "../../lib/catalog";
import { useAuth } from "../../lib/auth";
import { describeError, UserError } from "../../lib/errors";
import { getGuestProgress, recordGuestExamResult, toggleGuestBookmark } from "../../lib/guestProgress";
import {
  clearGuestExam,
  loadGuestExam,
  saveGuestExam,
  type GuestExamDraft,
} from "../../lib/guestExam";
import {
  finishExam,
  listPublicQuestions,
  listPublicQuestionsByIds,
  saveExamAnswer,
  scoreGuestExam,
  startExam,
  startCustomExam,
  abandonOpenExam,
  addBookmark,
  removeBookmark,
  loadRegisteredBookmarks,
  type PublicQuestion,
  type ScoredResult,
} from "../../lib/quiz";
import { useAsync } from "../../lib/useAsync";

type Phase = "loading" | "active" | "done" | "error";

const MAX_SECONDS = 14400;

function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/**
 * Timed exam. Signed-in students: the server starts and times the attempt, saves each answer,
 * and scores on submit, so a reload resumes the same attempt. Guests: the draft lives in this browser,
 * and scoring is done by the server without storing anything.
 */
export default function ExamPage() {
  const { bankId = "" } = useParams();
  const { user } = useAuth();
  const [search] = useSearchParams();
  return <ExamSessionPage key={`${bankId}|${user?.id ?? "guest"}|${examConfiguration(search.toString())}`} />;
}

function ExamSessionPage() {
  const { bankId = "" } = useParams();
  const [search] = useSearchParams();
  const config = examConfiguration(search.toString());
  const { ready, user } = useAuth();
  const userId = user?.id ?? null;
  const bank = useAsync(() => getBank(bankId), bankId);

  const [phase, setPhase] = useState<Phase>("loading");
  const [error, setError] = useState<string | null>(null);
  const [questions, setQuestions] = useState<PublicQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [guestDraft, setGuestDraft] = useState<GuestExamDraft | null>(null);
  const [deadline, setDeadline] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [current, setCurrent] = useState(0);
  const [result, setResult] = useState<ScoredResult | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [run, setRun] = useState(0);
  const [flags, setFlags] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [bookmarks, setBookmarks] = useState<Set<string>>(new Set());
  const [bookmarkBusy, setBookmarkBusy] = useState(false);
  const [bookmarksLoading, setBookmarksLoading] = useState(true);
  const bookmarkLock = useRef(false);
  const saveQueue = useRef(new ExamSaveQueue());
  const flagLock = useRef(false);
  const [flagBusy, setFlagBusy] = useState(false);
  const submitting = useRef(false);
  const autoSubmitted = useRef(false);
  // "البدء من جديد" links arrive with ?restart=1. The flag is consumed by the first load only.
  const restartOnce = useRef(useRestartParam());

  useEffect(() => {
    let active = true;
    setBookmarksLoading(true);
    if (!userId) {
      setBookmarks(new Set(getGuestProgress().bookmarks));
      setBookmarksLoading(false);
    } else if (questions.length) {
      void Promise.all([...new Set(questions.map((q) => q.bankId))].map(loadRegisteredBookmarks))
        .then((sets) => { if (active) setBookmarks(new Set(sets.flatMap((set) => [...set]))); })
        .catch((e) => { if (active) setError(describeError(e)); })
        .finally(() => { if (active) setBookmarksLoading(false); });
    }
    return () => { active = false; };
  }, [questions, userId]);

  // Load or resume the exam.
  useEffect(() => {
    if (!ready) return;
    let active = true;
    autoSubmitted.current = false;
    setPhase("loading");
    setError(null);
    setResult(null);
    setSaveError(null);
    setCurrent(0);
    setConfirmOpen(false);
    setSaving(false);
    saveQueue.current = new ExamSaveQueue();

    const fail = (e: unknown) => {
      console.error(e);
      if (!active) return;
      setError(describeError(e));
      setPhase("error");
    };

    (async () => {
      try {
        if (userId) {
          const parsed = examOptions(config);
          const bankIds = examBankIds(config, bankId);
          if (restartOnce.current) {
            restartOnce.current = false;
            // Closes the open attempt in this bank; it stays in history.
            await abandonOpenExam(bankIds[0]);
            if (!active) return;
          }
          const s = config
            ? await startCustomExam(
                bankIds,
                parsed.count,
                parsed.seconds,
                parsed.random,
              )
            : await startExam(bankId);
          if (!active) return;
          setAttemptId(s.attemptId);
          setGuestDraft(null);
          setQuestions(s.questions);
          setAnswers(s.answers);
          setFlags(new Set(s.flags ?? []));
          setDeadline(
            s.timeLimitSeconds > 0
              ? s.fetchedAt + s.remainingSeconds * 1000
              : 0,
          );
          setNow(Date.now());
          setPhase(s.questions.length ? "active" : "error");
          if (!s.questions.length) setError("لا توجد أسئلة في هذا البنك.");
          return;
        }

        if (restartOnce.current) {
          restartOnce.current = false;
          clearGuestExam(bankId);
        }
        const saved = loadGuestExam(bankId);
        if (saved) {
          const end = saved.startedAt + saved.timeLimitSeconds * 1000;
          if (saved.timeLimitSeconds > 0 && Date.now() >= end) {
            // Time ran out while the guest was away: score what was saved.
            const r = await scoreGuestExam(saved.questionIds, saved.answers);
            recordGuestExamResult(r.items);
            clearGuestExam(bankId);
            if (!active) return;
            setResult(r);
            setPhase("done");
            return;
          }
          const qs = await listPublicQuestionsByIds(saved.questionIds);
          if (!active) return;
          if (qs.length !== saved.questionIds.length || qs.some((q) => saved.answers[q.id] !== undefined && saved.answers[q.id] >= q.choices.length)) {
            throw new UserError("تغيّر محتوى الامتحان المحفوظ أو لم يعد متاحاً. لم تُحذف إجاباتك؛ يمكنك العودة إلى البنك والبدء من جديد.");
          }
          setAttemptId(null);
          setGuestDraft(saved);
          setQuestions(qs);
          setAnswers(saved.answers);
          setDeadline(saved.timeLimitSeconds > 0 ? end : 0);
          setFlags(new Set(saved.flags ?? []));
          setNow(Date.now());
          setPhase("active");
          return;
        }

        const parsed = examOptions(config);
        const bankIds = examBankIds(config, bankId);
        let qs = (await Promise.all(bankIds.map(listPublicQuestions))).flat();
        if (config && parsed.random) {
          for (let i = qs.length - 1; i > 0; i--) {
            const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
            [qs[i], qs[j]] = [qs[j], qs[i]];
          }
        }
        qs = qs.slice(0, config ? parsed.count : 1000);
        if (!active) return;
        if (qs.length === 0) throw new UserError("لا توجد أسئلة في هذا البنك.");
        const draft: GuestExamDraft = {
          startedAt: Date.now(),
          timeLimitSeconds: config
            ? parsed.seconds
            : Math.min(Math.max(qs.length * 60, 60), MAX_SECONDS),
          questionIds: qs.map((q) => q.id),
          answers: {},
        };
        saveGuestExam(bankId, draft);
        setAttemptId(null);
        setGuestDraft(draft);
        setQuestions(qs);
        setAnswers({});
        setDeadline(
          draft.timeLimitSeconds > 0
            ? draft.startedAt + draft.timeLimitSeconds * 1000
            : 0,
        );
        setFlags(new Set());
        setNow(Date.now());
        setPhase("active");
      } catch (e) {
        fail(e);
      }
    })();

    return () => {
      active = false;
    };
  }, [ready, userId, bankId, run, config]);

  // Clock: ticks once a second while the exam is running.
  useEffect(() => {
    if (phase !== "active") return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [phase]);

  const submit = useCallback(async () => {
    if (submitting.current) return;
    submitting.current = true;
    await saveQueue.current.flush();
    if (saveQueue.current.hasFailures) {
      submitting.current = false;
      setConfirmOpen(false);
      setError("تعذّر حفظ بعض الإجابات. أعد حفظها قبل التسليم.");
      return;
    }
    setConfirmOpen(false);
    setError(null);
    setPhase("loading");
    try {
      const r = attemptId
        ? await finishExam(attemptId)
        : await scoreGuestExam(
            guestDraft?.questionIds ?? questions.map((q) => q.id),
            answers,
          );
      if (!attemptId) {
        recordGuestExamResult(r.items);
        clearGuestExam(bankId);
      }
      setResult(r);
      setPhase("done");
    } catch (e) {
      console.error(e);
      setError(describeError(e));
      setPhase("active");
    } finally {
      submitting.current = false;
    }
  }, [attemptId, guestDraft, questions, answers, bankId]);

  useEffect(() => {
    if (phase !== "active") return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [phase]);
  const remainingMs = Math.max(0, deadline - now);

  // Submit once when time runs out. A failed submit leaves the exam open for a manual retry.
  useEffect(() => {
    if (
      phase === "active" &&
      deadline > 0 &&
      remainingMs === 0 &&
      !autoSubmitted.current
    ) {
      autoSubmitted.current = true;
      void submit();
    }
  }, [phase, deadline, remainingMs, submit]);

  const persistAnswer = async (qid: string, selected: number) => {
    if (!attemptId) return;
    const queue = saveQueue.current;
    setSaving(true);
    try {
      await queue.enqueue(qid, () => saveExamAnswer(attemptId, qid, selected));
      if (!queue.hasFailures) setSaveError(null);
    } catch (e) {
      setSaveError(describeError(e));
    } finally {
      setSaving(queue.pending > 0);
    }
  };

  const choose = async (qid: string, i: number) => {
    if (phase !== "active" || submitting.current || saveQueue.current.pending > 0 || (deadline > 0 && Date.now() >= deadline)) return;
    const next = { ...answers, [qid]: i };
    setAnswers(next);
    if (attemptId) {
      await persistAnswer(qid, i);
    } else if (guestDraft) {
      const draft = { ...guestDraft, answers: next };
      setGuestDraft(draft);
      saveGuestExam(bankId, draft);
    }
  };

  const restart = () => setRun((r) => r + 1);
  const backTo = `/banks/${bankId}`;
  const crumbs = [
    { label: "الرئيسية", to: "/" },
    { label: bank.data?.title ?? "…", to: backTo },
    { label: "امتحان" },
  ];

  if (phase === "done" && result) {
    return (
      <>
        <Breadcrumbs items={crumbs} />
        <ExamResultView
          result={result}
          onRestart={restart}
          backTo={backTo}
          history={<ExamHistory bankId={bankId} />}
        />
      </>
    );
  }

  if (phase === "loading") {
    return (
      <>
        <Breadcrumbs items={crumbs} />
        <LoadingBlock
          label={
            submitting.current ? "جارٍ تصحيح الامتحان…" : "جارٍ تحميل الامتحان…"
          }
        />
      </>
    );
  }

  if (phase === "error") {
    return (
      <>
        <Breadcrumbs items={crumbs} />
        <Notice tone="error">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{error ?? "تعذّر تحميل الامتحان."}</span>
            <div className="flex gap-2">
              <ActionButton size="sm" variant="secondary" onClick={restart}>
                إعادة المحاولة
              </ActionButton>
              <Link
                to={backTo}
                className="rounded-full px-4 py-2 text-xs font-semibold text-muted hover:text-fg"
              >
                العودة إلى البنك
              </Link>
            </div>
          </div>
        </Notice>
      </>
    );
  }

  const q = questions[current];
  const answeredCount = questions.filter(
    (x) => answers[x.id] !== undefined,
  ).length;
  const unanswered = questions.length - answeredCount;
  const low = deadline > 0 && remainingMs < 5 * 60 * 1000;

  return (
    <>
      <Breadcrumbs items={crumbs} />

      <div className="sticky top-16 z-10 -mx-4 mb-8 border-b border-border bg-bg/85 px-4 py-4 backdrop-blur-md sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-widest text-gold">
              امتحان
            </p>
            <p className="truncate font-semibold">{bank.data?.title}</p>
          </div>
          <div
            dir="ltr"
            role="timer"
            aria-live="off"
            aria-label={`الوقت المتبقي ${deadline > 0 ? formatTime(remainingMs) : "دون توقيت"}`}
            className={`rounded-full border px-5 py-2 font-mono text-lg font-semibold tabular-nums transition ${
              low
                ? "border-rose-500/50 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                : "border-border bg-surface"
            }`}
          >
            {deadline > 0 ? formatTime(remainingMs) : "دون توقيت"}
          </div>
        </div>
        <div className="mt-4">
          <ProgressBar
            value={answeredCount}
            max={questions.length}
            label="الأسئلة المُجابة"
          />
        </div>
      </div>

      {error && <Notice tone="error">{error}</Notice>}
      {saveError && (
        <Notice tone="warning">
          تعذّر حفظ الإجابة على الخادم: {saveError}
          <ActionButton
            disabled={saving}
            onClick={async () => {
              if (!attemptId || submitting.current || saveQueue.current.pending > 0) return;
              await Promise.all(Object.entries(answers).map(([qid, value]) => persistAnswer(qid, value)));
            }}
          >
            إعادة حفظ الإجابات
          </ActionButton>
        </Notice>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0 space-y-8">
          {q && (
            <QuestionView
              key={q.id}
              questionId={q.id}
              index={current}
              total={questions.length}
              body={q.body}
              choices={q.choices}
              selected={answers[q.id] ?? null}
              result={null}
              showFeedback={false}
              bookmarked={bookmarks.has(q.id)}
              onBookmark={bookmarkBusy || bookmarksLoading ? undefined : async () => {
                if (bookmarkLock.current) return;
                bookmarkLock.current = true;
                setBookmarkBusy(true);
                try {
                  let on = !bookmarks.has(q.id);
                  if (userId) {
                    if (on) await addBookmark(userId, q.id);
                    else await removeBookmark(userId, q.id);
                  } else on = toggleGuestBookmark(q.id);
                  setBookmarks((previous) => {
                    const next = new Set(previous);
                    if (on) next.add(q.id); else next.delete(q.id);
                    return next;
                  });
                } catch (e) { setError(describeError(e)); }
                finally { bookmarkLock.current = false; setBookmarkBusy(false); }
              }}
              onChoose={(i) => choose(q.id, i)}
              disabled={
                submitting.current ||
                saving ||
                (deadline > 0 && remainingMs === 0)
              }
            />
          )}

          {q && (
            <ActionButton
              aria-pressed={flags.has(q.id)}
              disabled={saving || flagBusy || submitting.current || (deadline > 0 && remainingMs === 0)}
              onClick={async () => {
                if (flagLock.current || submitting.current) return;
                flagLock.current = true;
                setFlagBusy(true);
                const next = new Set(flags);
                if (next.has(q.id)) next.delete(q.id);
                else next.add(q.id);
                try {
                  if (attemptId) {
                    const { error } = await platformClient().rpc(
                      "flag_exam_question",
                      {
                        p_attempt: attemptId,
                        p_question: q.id,
                        p_flag: next.has(q.id),
                      },
                    );
                    if (error) throw error;
                  } else if (guestDraft) {
                    const draft = { ...guestDraft, flags: [...next] };
                    setGuestDraft(draft);
                    saveGuestExam(bankId, draft);
                  }
                  setFlags(next);
                } catch (e) {
                  setError(describeError(e));
                } finally {
                  flagLock.current = false;
                  setFlagBusy(false);
                }
              }}
            >
              {flags.has(q.id) ? "◆ معلّم للمراجعة" : "تعليم للمراجعة لاحقاً"}
            </ActionButton>
          )}
          <nav
            className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6"
            aria-label="التنقل بين الأسئلة"
          >
            <ActionButton
              variant="secondary"
              disabled={current === 0}
              onClick={() => setCurrent((c) => c - 1)}
            >
              السابق
            </ActionButton>
            <div className="flex gap-3">
              <ActionButton
                variant="danger"
                onClick={() => setConfirmOpen(true)}
              >
                تسليم الامتحان
              </ActionButton>
              <ActionButton
                variant="primary"
                disabled={current >= questions.length - 1}
                onClick={() => setCurrent((c) => c + 1)}
              >
                التالي
              </ActionButton>
            </div>
          </nav>
        </div>

        <aside
          aria-label="قائمة الأسئلة"
          className="space-y-4 rounded-3xl glass-panel p-5 shadow-sm lg:sticky lg:top-44 lg:self-start"
        >
          <p className="text-sm font-semibold">الأسئلة</p>
          <div className="grid grid-cols-6 gap-2 sm:grid-cols-8 lg:grid-cols-5">
            {questions.map((x, i) => {
              const done = answers[x.id] !== undefined;
              return (
                <button
                  key={x.id}
                  type="button"
                  onClick={() => setCurrent(i)}
                  aria-label={`السؤال ${i + 1}${done ? " — مُجاب" : " — بدون إجابة"}`}
                  aria-current={i === current ? "step" : undefined}
                  className={`min-h-11 rounded-xl border text-xs font-semibold tabular-nums transition ${
                    i === current
                      ? "border-accent bg-accent text-accent-fg"
                      : done
                        ? "border-accent/40 bg-accent/10 text-accent"
                        : "border-border text-muted hover:text-fg"
                  }`}
                >
                  {i + 1}
                  {flags.has(x.id) ? " ◆" : ""}
                </button>
              );
            })}
          </div>
          <p className="text-xs leading-relaxed text-muted">
            {unanswered > 0
              ? `بقي ${unanswered} سؤال بدون إجابة.`
              : "تمت الإجابة عن جميع الأسئلة."}
          </p>
          {!user && (
            <p className="text-xs leading-relaxed text-muted">
              أنت تمتحن كضيف: يُحفظ التقدم في هذا المتصفح فقط.{" "}
              <Link to="/entry" className="text-accent hover:underline">
                سجّل الدخول
              </Link>{" "}
              لحفظ النتائج في حسابك.
            </p>
          )}
        </aside>
      </div>

      {confirmOpen && (
        <ConfirmDialog
          title="تسليم الامتحان؟"
          message={
            unanswered > 0
              ? `لا يزال ${unanswered} سؤال بدون إجابة، وستُحسب كإجابات خاطئة. بعد التسليم لا يمكن تعديل الإجابات.`
              : "بعد التسليم لا يمكن تعديل الإجابات، وسيظهر التصحيح الكامل."
          }
          confirmLabel="تسليم"
          busy={submitting.current}
          onConfirm={submit}
          onCancel={() => setConfirmOpen(false)}
        />
      )}
    </>
  );
}
