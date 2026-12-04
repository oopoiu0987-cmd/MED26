// Guest progress lives in this browser only (localStorage). It is never sent to
// Supabase; a signed-in user's progress is stored server-side under RLS instead.
const KEY = 'med26-guest-progress';

export interface GuestAnswer {
  selected: number;
  correct: boolean;
  answeredAt: string;
}

export interface GuestProgress {
  answers: Record<string, GuestAnswer>;
  bookmarks: string[];
}

const empty = (): GuestProgress => ({ answers: {}, bookmarks: [] });

export function getGuestProgress(): GuestProgress {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty();
    const parsed = JSON.parse(raw) as Partial<GuestProgress> | null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return empty();
    const answers: Record<string, GuestAnswer> = {};
    if (parsed.answers && typeof parsed.answers === 'object' && !Array.isArray(parsed.answers)) {
      for (const [id, answer] of Object.entries(parsed.answers)) {
        if (!answer || typeof answer !== 'object' || !Number.isInteger(answer.selected) || answer.selected < 0 || answer.selected > 9 || typeof answer.correct !== 'boolean' || typeof answer.answeredAt !== 'string' || !Number.isFinite(Date.parse(answer.answeredAt))) continue;
        Object.defineProperty(answers, id, { value: answer, enumerable: true, configurable: true, writable: true });
      }
    }
    return {
      answers,
      bookmarks: Array.isArray(parsed.bookmarks) ? [...new Set(parsed.bookmarks.filter((b) => typeof b === 'string' && b.length > 0))] : [],
    };
  } catch {
    return empty();
  }
}

function save(progress: GuestProgress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // Storage can be unavailable (private mode or blocked); progress then lasts only for this page.
  }
}

export function recordGuestAnswer(questionId: string, selected: number, correct: boolean): void {
  const progress = getGuestProgress();
  progress.answers[questionId] = { selected, correct, answeredAt: new Date().toISOString() };
  save(progress);
}

/** Mirror registered exam progress locally, without overwriting skipped questions or bookmarks. */
export function recordGuestExamResult(items: { questionId: string; selected: number | null; isCorrect: boolean }[]): void {
  const progress = getGuestProgress();
  const answeredAt = new Date().toISOString();
  for (const item of items) {
    if (item.selected === null || !Number.isInteger(item.selected) || item.selected < 0 || item.selected > 9) continue;
    progress.answers[item.questionId] = { selected: item.selected, correct: item.isCorrect, answeredAt };
  }
  save(progress);
}

/** Toggles a bookmark and returns whether the question is now bookmarked. */
export function toggleGuestBookmark(questionId: string): boolean {
  const progress = getGuestProgress();
  const exists = progress.bookmarks.includes(questionId);
  progress.bookmarks = exists
    ? progress.bookmarks.filter((id) => id !== questionId)
    : [...progress.bookmarks, questionId];
  save(progress);
  return !exists;
}

export function clearGuestProgress(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear if storage is unavailable.
  }
}

/** Remove study answers for one bank without touching bookmarks or other banks. */
export function clearGuestAnswers(questionIds: string[]): void {
  if (!questionIds.length) return;
  const ids = new Set(questionIds);
  const progress = getGuestProgress();
  for (const id of ids) delete progress.answers[id];
  save(progress);
}
