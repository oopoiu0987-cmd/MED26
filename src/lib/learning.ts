import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from './auth';
import { describeError, UserError } from './errors';
import { clearGuestAnswers, getGuestProgress, recordGuestAnswer, toggleGuestBookmark } from './guestProgress';
import { supabase } from './supabase';
import {
  addBookmark,
  checkAnswer,
  loadRegisteredBookmarks,
  loadRegisteredProgress,
  removeBookmark,
  type AnswerResult,
} from './quiz';

export interface AnswerRecord {
  selected: number;
  isCorrect: boolean;
}

export interface LearningState {
  loading: boolean;
  error: string | null;
  /** True for signed-in students (progress on the server); false for guests (this browser). */
  registered: boolean;
  answers: Map<string, AnswerRecord>;
  bookmarks: Set<string>;
  submit: (questionId: string, selected: number) => Promise<AnswerResult>;
  reset: (questionIds: string[]) => Promise<void>;
  toggleBookmark: (questionId: string) => Promise<void>;
  reload: () => void;
}

/** Progress is tagged with its auth/bank context, including asynchronous writes. */
export function useLearning(bankId: string): LearningState {
  const { ready, user } = useAuth();
  const userId = user?.id ?? null;
  const [tick, setTick] = useState(0);
  const [state, setState] = useState<{
    key: string;
    loading: boolean;
    error: string | null;
    answers: Map<string, AnswerRecord>;
    bookmarks: Set<string>;
  }>({ key: '', loading: true, error: null, answers: new Map(), bookmarks: new Set() });
  const stateKey = `${bankId}|${userId ?? 'guest'}|${tick}`;
  const latest = useRef({ stateKey, ready, state });
  latest.current = { stateKey, ready, state };
  const pending = useRef(new Set<string>());

  useEffect(() => {
    if (!ready) return;
    let active = true;
    const apply = (answers: Map<string, AnswerRecord>, bookmarks: Set<string>) => {
      if (active) setState({ key: stateKey, loading: false, error: null, answers, bookmarks });
    };
    const fail = (e: unknown) => {
      console.error(e);
      if (active) setState({ key: stateKey, loading: false, error: describeError(e), answers: new Map(), bookmarks: new Set() });
    };
    if (userId) {
      Promise.all([loadRegisteredProgress(bankId), loadRegisteredBookmarks(bankId)])
        .then(([progress, bookmarks]) => apply(progress, bookmarks))
        .catch(fail);
    } else {
      try {
        const local = getGuestProgress();
        const answers = new Map<string, AnswerRecord>();
        for (const [id, a] of Object.entries(local.answers)) {
          if (a && Number.isInteger(a.selected) && a.selected >= 0 && typeof a.correct === 'boolean') {
            answers.set(id, { selected: a.selected, isCorrect: a.correct });
          }
        }
        apply(answers, new Set(local.bookmarks));
      } catch (e) { fail(e); }
    }
    return () => { active = false; };
  }, [bankId, ready, userId, tick, stateKey]);

  useEffect(() => () => { latest.current = { ...latest.current, ready: false }; }, []);

  const ensureCurrent = useCallback(() => {
    const now = latest.current;
    if (!now.ready || now.stateKey !== stateKey || now.state.key !== stateKey || now.state.loading || now.state.error) {
      throw new UserError('انتظر تحميل تقدمك، أو أعد المحاولة بعد تغيّر الحساب أو البنك.');
    }
  }, [stateKey]);

  // Reject duplicate clicks synchronously, before React has rendered a busy flag.
  const mutate = useCallback(async <T,>(operation: string, task: () => Promise<T>): Promise<T> => {
    ensureCurrent();
    const key = `${stateKey}|${operation}`;
    if (pending.current.has(key)) throw new UserError('جارٍ حفظ هذا الإجراء.');
    pending.current.add(key);
    try { return await task(); } finally { pending.current.delete(key); }
  }, [ensureCurrent, stateKey]);

  const submit = useCallback((questionId: string, selected: number) => mutate(`answer:${questionId}`, async () => {
    const result = await checkAnswer(questionId, selected);
    ensureCurrent();
    if (!userId) recordGuestAnswer(questionId, selected, result.isCorrect);
    setState((s) => {
      if (s.key !== stateKey) return s;
      const next = new Map(s.answers);
      next.set(questionId, { selected, isCorrect: result.isCorrect });
      return { ...s, answers: next };
    });
    return result;
  }), [mutate, ensureCurrent, userId, stateKey]);

  const toggle = useCallback((questionId: string) => mutate(`bookmark:${questionId}`, async () => {
    const wasOn = latest.current.state.bookmarks.has(questionId);
    let nowOn: boolean;
    if (userId) {
      if (wasOn) await removeBookmark(userId, questionId);
      else await addBookmark(userId, questionId);
      ensureCurrent();
      nowOn = !wasOn;
    } else {
      nowOn = toggleGuestBookmark(questionId);
    }
    setState((s) => {
      if (s.key !== stateKey) return s;
      const next = new Set(s.bookmarks);
      if (nowOn) next.add(questionId); else next.delete(questionId);
      return { ...s, bookmarks: next };
    });
  }), [mutate, ensureCurrent, userId, stateKey]);

  const reset = useCallback((questionIds: string[]) => mutate('reset', async () => {
    if (!questionIds.length) return;
    if (userId) {
      if (!supabase) throw new UserError('الخدمة غير مهيأة.');
      const { error } = await supabase.from('progress').delete().eq('user_id', userId).in('question_id', questionIds);
      if (error) throw error;
      ensureCurrent();
    } else { clearGuestAnswers(questionIds); }
    setState((s) => {
      if (s.key !== stateKey) return s;
      const ids = new Set(questionIds);
      return { ...s, answers: new Map([...s.answers].filter(([id]) => !ids.has(id))) };
    });
  }), [mutate, ensureCurrent, userId, stateKey]);

  const current = state.key === stateKey;
  return {
    loading: !ready || !current || state.loading,
    error: current ? state.error : null,
    registered: Boolean(userId),
    answers: current ? state.answers : new Map(),
    bookmarks: current ? state.bookmarks : new Set(),
    submit, reset, toggleBookmark: toggle,
    reload: () => setTick((t) => t + 1),
  };
}

export function readCompletedBanks(key: string): Record<string, boolean> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).filter(([, value]) => value === true));
  } catch { return {}; }
}

/** Server is authoritative for accounts; guests keep their own browser-only checklist. */
export function useBankChecklist() {
  const { user, ready } = useAuth();
  const userId = user?.id ?? null;
  const key = `med26-completed-banks:${userId ?? 'guest'}`;
  const [tick, setTick] = useState(0);
  const [state, setState] = useState({ key: '', loaded: false, completed: {} as Record<string, boolean>, error: null as string | null });
  const [pendingIds, setPendingIds] = useState(new Set<string>());
  const pending = useRef(new Set<string>());
  const latest = useRef({ key, ready });
  latest.current = { key, ready };
  useEffect(() => () => { latest.current = { ...latest.current, ready: false }; }, []);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    setState({ key, loaded: false, completed: userId ? {} : readCompletedBanks(key), error: null });
    setPendingIds(new Set());
    const load = async () => {
      if (!userId) return readCompletedBanks(key);
      if (!supabase) throw new UserError('الخدمة غير مهيأة.');
      const ids: string[] = [];
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await supabase.from('student_bank_tasks').select('bank_id').eq('user_id', userId)
          .order('bank_id').range(offset, offset + 999);
        if (error) throw error;
        const rows = data ?? [];
        ids.push(...rows.map((row) => row.bank_id as string));
        if (rows.length < 1000) break;
      }
      return Object.fromEntries(ids.map((id) => [id, true]));
    };
    void load().then((completed) => {
      if (active) setState({ key, loaded: true, completed, error: null });
    }, (e: unknown) => {
      if (active) setState({ key, loaded: false, completed: {}, error: describeError(e) });
    });
    return () => { active = false; };
  }, [ready, userId, key, tick]);

  const toggle = async (id: string) => {
    if (!ready || !state.loaded || state.key !== key || latest.current.key !== key || !latest.current.ready) return;
    const operationKey = `${key}|${id}`;
    if (pending.current.has(operationKey)) return;
    pending.current.add(operationKey);
    setPendingIds((s) => new Set([...s, id]));
    const completed = !state.completed[id];
    try {
      if (userId) {
        if (!supabase) throw new UserError('الخدمة غير مهيأة.');
        // DO NOTHING needs only INSERT; the table intentionally has no UPDATE grant.
        const result = completed
          ? await supabase.from('student_bank_tasks').upsert({ user_id: userId, bank_id: id }, { onConflict: 'user_id,bank_id', ignoreDuplicates: true })
          : await supabase.from('student_bank_tasks').delete().eq('user_id', userId).eq('bank_id', id);
        if (result.error) throw result.error;
      }
      if (latest.current.key !== key || !latest.current.ready) return;
      setState((s) => {
        if (s.key !== key) return s;
        const next = { ...s.completed, [id]: completed };
        if (!userId) {
          try { localStorage.setItem(key, JSON.stringify(next)); }
          catch { return { ...s, completed: next, error: 'تعذّر الحفظ في المتصفح؛ ستبقى العلامة لهذه الصفحة فقط.' }; }
        }
        return { ...s, completed: next, error: null };
      });
    } catch (e) {
      if (latest.current.key === key && latest.current.ready) setState((s) => s.key === key ? { ...s, error: describeError(e) } : s);
    } finally {
      pending.current.delete(operationKey);
      if (latest.current.key === key && latest.current.ready) setPendingIds((s) => new Set([...s].filter((value) => value !== id)));
    }
  };
  const current = state.key === key;
  return {
    completed: current ? state.completed : {},
    loading: !ready || !current || (!state.loaded && !state.error),
    canToggle: ready && current && state.loaded,
    error: current ? state.error : null,
    pendingIds, toggle,
    reload: () => { if (!pending.current.size) setTick((t) => t + 1); },
  };
}

export type ReviewFilter = 'due' | 'wrong' | 'saved' | 'difficult';

export async function loadReviewQueue(filter: ReviewFilter, after: string | null = null) {
  if (!supabase) throw new UserError('الخدمة غير مهيأة.');
  const { data, error } = await supabase.rpc('review_queue_for_filter', { p_filter: filter, p_after: after });
  if (error) throw error;
  const rows = (data ?? []) as {
    id: string; bank_id: string; position: number; body: string; choices: string[];
    wrong: boolean; saved: boolean; difficult: boolean; due: boolean;
  }[];
  return rows.map((q) => ({ ...q, bankId: q.bank_id }));
}
