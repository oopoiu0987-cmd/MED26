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
    if (!parsed || typeof parsed !== 'object') return empty();
    return {
      answers: parsed.answers && typeof parsed.answers === 'object' ? parsed.answers : {},
      bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks.filter((b) => typeof b === 'string') : [],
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
