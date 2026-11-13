// Pure rules for restarts and attempt history. No Supabase imports, so these are unit-tested.

/** A study or review session is unfinished when some, but not all, questions have been answered. */
export function isUnfinished(answered: number, total: number): boolean {
  return answered > 0 && answered < total;
}

/** Whole-number percentage, or 0 when there are no questions. */
export function percent(score: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((score / total) * 100);
}

export type AttemptState = "open" | "completed" | "closed";

/** Abandoned attempts are "closed" (kept in history, not scored). */
export function attemptState(row: { status: string; abandoned: boolean }): AttemptState {
  if (row.status === "in_progress") return "open";
  return row.abandoned ? "closed" : "completed";
}

export const ATTEMPT_LABEL: Record<AttemptState, string> = {
  open: "مفتوح",
  completed: "مكتمل",
  closed: "مُنهى",
};

/** Restarting discards current answers. Confirm only when there is unfinished work to lose. */
export function needsRestartConfirmation(opts: { answered: number; total: number; examOpen: boolean }): boolean {
  return opts.examOpen || isUnfinished(opts.answered, opts.total);
}
