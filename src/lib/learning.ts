import { useCallback, useEffect, useState } from 'react';
import { useAuth } from './auth';
import { describeError } from './errors';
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

/**
 * Progress and bookmarks for one bank. Signed-in students use the server; guests use local storage.
 * Waits for auth to finish loading so a student is never shown guest progress by mistake.
 */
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

  useEffect(() => {
    if (!ready) return;
    let active = true;
    const apply = (answers: Map<string, AnswerRecord>, bookmarks: Set<string>) => {
      if (active) setState({ key: stateKey, loading: false, error: null, answers, bookmarks });
    };
    const fail = (e: unknown) => {
      console.error(e);
      if (active) setState((s) => ({ ...s, key: stateKey, loading: false, error: describeError(e) }));
    };

    if (userId) {
      Promise.all([loadRegisteredProgress(bankId), loadRegisteredBookmarks(bankId)])
        .then(([progress, bookmarks]) => apply(progress, bookmarks))
        .catch(fail);
    } else {
      const local = getGuestProgress();
      const answers = new Map<string, AnswerRecord>(
        Object.entries(local.answers).map(([id, a]) => [id, { selected: a.selected, isCorrect: a.correct }]),
      );
      apply(answers, new Set(local.bookmarks));
    }
    return () => {
      active = false;
    };
  }, [bankId, ready, userId, tick, stateKey]);

  const current = state.key === stateKey;
  const answers = current ? state.answers : new Map<string, AnswerRecord>();
  const bookmarks = current ? state.bookmarks : new Set<string>();

  const submit = useCallback(
    async (questionId: string, selected: number) => {
      const result = await checkAnswer(questionId, selected);
      if (!userId) recordGuestAnswer(questionId, selected, result.isCorrect);
      setState((s) => {
        const next = new Map(s.answers);
        next.set(questionId, { selected, isCorrect: result.isCorrect });
        return { ...s, answers: next };
      });
      return result;
    },
    [userId],
  );

  const toggle = useCallback(
    async (questionId: string) => {
      if (userId) {
        if (bookmarks.has(questionId)) await removeBookmark(userId, questionId);
        else await addBookmark(userId, questionId);
        setState((s) => {
          const next = new Set(s.bookmarks);
          if (next.has(questionId)) next.delete(questionId);
          else next.add(questionId);
          return { ...s, bookmarks: next };
        });
      } else {
        const nowOn = toggleGuestBookmark(questionId);
        setState((s) => {
          const next = new Set(s.bookmarks);
          if (nowOn) next.add(questionId);
          else next.delete(questionId);
          return { ...s, bookmarks: next };
        });
      }
    },
    [userId, bookmarks],
  );

  const reset = useCallback(async (questionIds: string[]) => {
    if (userId) {
      if (!supabase) throw new Error('الخدمة غير مهيأة.');
      const { error } = await supabase
        .from('progress')
        .delete()
        .eq('user_id', userId)
        .in('question_id', questionIds);
      if (error) throw error;
    } else {
      clearGuestAnswers(questionIds);
    }
    setState((s) => {
      const ids = new Set(questionIds);
      const answers = new Map([...s.answers].filter(([id]) => !ids.has(id)));
      return { ...s, answers };
    });
  }, [userId]);

  return {
    loading: !ready || !current || state.loading,
    error: current ? state.error : null,
    registered: Boolean(userId),
    answers,
    bookmarks,
    submit,
    reset,
    toggleBookmark: toggle,
    reload: () => setTick((t) => t + 1),
  };
}
