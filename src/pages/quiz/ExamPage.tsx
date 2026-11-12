import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Breadcrumbs from '../../components/Breadcrumbs';
import ConfirmDialog from '../../components/ConfirmDialog';
import ExamResultView from '../../components/quiz/ExamResultView';
import ProgressBar from '../../components/quiz/ProgressBar';
import QuestionView from '../../components/quiz/QuestionView';
import { ActionButton, LoadingBlock, Notice } from '../../components/admin/ui';
import { getBank } from '../../lib/catalog';
import { useAuth } from '../../lib/auth';
import { describeError, UserError } from '../../lib/errors';
import { clearGuestExam, loadGuestExam, saveGuestExam, type GuestExamDraft } from '../../lib/guestExam';
import {
  finishExam,
  listPublicQuestions,
  listPublicQuestionsByIds,
  saveExamAnswer,
  scoreGuestExam,
  startExam,
  type PublicQuestion,
  type ScoredResult,
} from '../../lib/quiz';
import { useAsync } from '../../lib/useAsync';

type Phase = 'loading' | 'active' | 'done' | 'error';

const MAX_SECONDS = 14400;

function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/**
 * Timed exam. Signed-in students: the server starts and times the attempt, saves each answer,
 * and scores on submit, so a reload resumes the same attempt. Guests: the draft lives in this browser,
 * and scoring is done by the server without storing anything.
 */
export default function ExamPage() {
  const { bankId = '' } = useParams();
  const { ready, user } = useAuth();
  const userId = user?.id ?? null;
  const bank = useAsync(() => getBank(bankId), bankId);

  const [phase, setPhase] = useState<Phase>('loading');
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
  const submitting = useRef(false);
  const autoSubmitted = useRef(false);

  // Load or resume the exam.
  useEffect(() => {
    if (!ready) return;
    let active = true;
    autoSubmitted.current = false;
    setPhase('loading');
    setError(null);
    setResult(null);
    setSaveError(null);
    setCurrent(0);

    const fail = (e: unknown) => {
      console.error(e);
      if (!active) return;
      setError(describeError(e));
      setPhase('error');
    };

    (async () => {
      try {
        if (userId) {
          const s = await startExam(bankId);
          if (!active) return;
          setAttemptId(s.attemptId);
          setGuestDraft(null);
          setQuestions(s.questions);
          setAnswers(s.answers);
          setDeadline(s.fetchedAt + s.remainingSeconds * 1000);
          setNow(Date.now());
          setPhase(s.questions.length ? 'active' : 'error');
          if (!s.questions.length) setError('لا توجد أسئلة في هذا البنك.');
          return;
        }

        const saved = loadGuestExam(bankId);
        if (saved) {
          const end = saved.startedAt + saved.timeLimitSeconds * 1000;
          if (Date.now() >= end) {
            // Time ran out while the guest was away: score what was saved.
            const r = await scoreGuestExam(saved.questionIds, saved.answers);
            clearGuestExam(bankId);
            if (!active) return;
            setResult(r);
            setPhase('done');
            return;
          }
          const qs = await listPublicQuestionsByIds(saved.questionIds);
          if (!active) return;
          setAttemptId(null);
          setGuestDraft(saved);
          setQuestions(qs);
          setAnswers(saved.answers);
          setDeadline(end);
          setNow(Date.now());
          setPhase('active');
          return;
        }

        const qs = await listPublicQuestions(bankId);
        if (!active) return;
        if (qs.length === 0) throw new UserError('لا توجد أسئلة في هذا البنك.');
        const draft: GuestExamDraft = {
          startedAt: Date.now(),
          timeLimitSeconds: Math.min(Math.max(qs.length * 60, 60), MAX_SECONDS),
          questionIds: qs.map((q) => q.id),
          answers: {},
        };
        saveGuestExam(bankId, draft);
        setAttemptId(null);
        setGuestDraft(draft);
        setQuestions(qs);
        setAnswers({});
        setDeadline(draft.startedAt + draft.timeLimitSeconds * 1000);
        setNow(Date.now());
        setPhase('active');
      } catch (e) {
        fail(e);
      }
    })();

    return () => {
      active = false;
    };
  }, [ready, userId, bankId, run]);

  // Clock: ticks once a second while the exam is running.
  useEffect(() => {
    if (phase !== 'active') return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [phase]);

  const submit = useCallback(async () => {
    if (submitting.current) return;
    submitting.current = true;
    setConfirmOpen(false);
    setError(null);
    setPhase('loading');
    try {
      const r = attemptId
        ? await finishExam(attemptId)
        : await scoreGuestExam(guestDraft?.questionIds ?? questions.map((q) => q.id), answers);
      if (!attemptId) clearGuestExam(bankId);
      setResult(r);
      setPhase('done');
    } catch (e) {
      console.error(e);
      setError(describeError(e));
      setPhase('active');
    } finally {
      submitting.current = false;
    }
  }, [attemptId, guestDraft, questions, answers, bankId]);

  const remainingMs = Math.max(0, deadline - now);

  // Submit once when time runs out. A failed submit leaves the exam open for a manual retry.
  useEffect(() => {
    if (phase === 'active' && deadline > 0 && remainingMs === 0 && !autoSubmitted.current) {
      autoSubmitted.current = true;
      void submit();
    }
  }, [phase, deadline, remainingMs, submit]);

  const choose = async (qid: string, i: number) => {
    if (phase !== 'active') return;
    const next = { ...answers, [qid]: i };
    setAnswers(next);
    setSaveError(null);
    if (attemptId) {
      try {
        await saveExamAnswer(attemptId, qid, i);
      } catch (e) {
        console.error(e);
        setSaveError(describeError(e));
      }
    } else if (guestDraft) {
      const draft = { ...guestDraft, answers: next };
      setGuestDraft(draft);
      saveGuestExam(bankId, draft);
    }
  };

  const restart = () => setRun((r) => r + 1);
  const backTo = `/banks/${bankId}`;
  const crumbs = [
    { label: 'الرئيسية', to: '/' },
    { label: bank.data?.title ?? '…', to: backTo },
    { label: 'امتحان' },
  ];

  if (phase === 'done' && result) {
    return (
      <>
        <Breadcrumbs items={crumbs} />
        <ExamResultView result={result} onRestart={restart} backTo={backTo} />
      </>
    );
  }

  if (phase === 'loading') {
    return (
      <>
        <Breadcrumbs items={crumbs} />
        <LoadingBlock label={submitting.current ? 'جارٍ تصحيح الامتحان…' : 'جارٍ تحميل الامتحان…'} />
      </>
    );
  }

  if (phase === 'error') {
    return (
      <>
        <Breadcrumbs items={crumbs} />
        <Notice tone="error">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{error ?? 'تعذّر تحميل الامتحان.'}</span>
            <div className="flex gap-2">
              <ActionButton size="sm" variant="secondary" onClick={restart}>
                إعادة المحاولة
              </ActionButton>
              <Link to={backTo} className="rounded-full px-4 py-2 text-xs font-semibold text-muted hover:text-fg">
                العودة إلى البنك
              </Link>
            </div>
          </div>
        </Notice>
      </>
    );
  }

  const q = questions[current];
  const answeredCount = questions.filter((x) => answers[x.id] !== undefined).length;
  const unanswered = questions.length - answeredCount;
  const low = remainingMs < 5 * 60 * 1000;

  return (
    <>
      <Breadcrumbs items={crumbs} />

      <div className="sticky top-16 z-10 -mx-4 mb-8 border-b border-border bg-bg/85 px-4 py-4 backdrop-blur-md sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-widest text-gold">امتحان</p>
            <p className="truncate font-semibold">{bank.data?.title}</p>
          </div>
          <div
            dir="ltr"
            role="timer"
            aria-live="off"
            aria-label={`الوقت المتبقي ${formatTime(remainingMs)}`}
            className={`rounded-full border px-5 py-2 font-mono text-lg font-semibold tabular-nums transition ${
              low ? 'border-rose-500/50 bg-rose-500/10 text-rose-600 dark:text-rose-400' : 'border-border bg-surface'
            }`}
          >
            {formatTime(remainingMs)}
          </div>
        </div>
        <div className="mt-4">
          <ProgressBar value={answeredCount} max={questions.length} label="الأسئلة المُجابة" />
        </div>
      </div>

      {error && <Notice tone="error">{error}</Notice>}
      {saveError && <Notice tone="warning">تعذّر حفظ الإجابة على الخادم: {saveError}</Notice>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0 space-y-8">
          {q && (
            <QuestionView
              key={q.id}
              index={current}
              total={questions.length}
              body={q.body}
              choices={q.choices}
              selected={answers[q.id] ?? null}
              result={null}
              showFeedback={false}
              onChoose={(i) => choose(q.id, i)}
              disabled={submitting.current}
            />
          )}

          <nav className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6" aria-label="التنقل بين الأسئلة">
            <ActionButton variant="secondary" disabled={current === 0} onClick={() => setCurrent((c) => c - 1)}>
              السابق
            </ActionButton>
            <div className="flex gap-3">
              <ActionButton variant="danger" onClick={() => setConfirmOpen(true)}>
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

        <aside aria-label="قائمة الأسئلة" className="space-y-4 rounded-3xl glass-panel p-5 shadow-sm lg:sticky lg:top-44 lg:self-start">
          <p className="text-sm font-semibold">الأسئلة</p>
          <div className="grid grid-cols-6 gap-2 sm:grid-cols-8 lg:grid-cols-5">
            {questions.map((x, i) => {
              const done = answers[x.id] !== undefined;
              return (
                <button
                  key={x.id}
                  type="button"
                  onClick={() => setCurrent(i)}
                  aria-label={`السؤال ${i + 1}${done ? ' — مُجاب' : ' — بدون إجابة'}`}
                  aria-current={i === current ? 'step' : undefined}
                  className={`min-h-11 rounded-xl border text-xs font-semibold tabular-nums transition ${
                    i === current
                      ? 'border-accent bg-accent text-accent-fg'
                      : done
                        ? 'border-accent/40 bg-accent/10 text-accent'
                        : 'border-border text-muted hover:text-fg'
                  }`}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
          <p className="text-xs leading-relaxed text-muted">
            {unanswered > 0 ? `بقي ${unanswered} سؤال بدون إجابة.` : 'تمت الإجابة عن جميع الأسئلة.'}
          </p>
          {!user && (
            <p className="text-xs leading-relaxed text-muted">
              أنت تمتحن كضيف: يُحفظ التقدم في هذا المتصفح فقط.{' '}
              <Link to="/entry" className="text-accent hover:underline">
                سجّل الدخول
              </Link>{' '}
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
              : 'بعد التسليم لا يمكن تعديل الإجابات، وسيظهر التصحيح الكامل.'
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
