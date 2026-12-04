/** Keep the user's draft intact; only whole minutes from 1 to 300 can start a session. */
export function parseFocusMinutes(draft: string): number | null {
  if (!/^\d+$/.test(draft.trim())) return null;
  const minutes = Number(draft);
  return Number.isInteger(minutes) && minutes >= 1 && minutes <= 300 ? minutes * 60 : null;
}

/** An expired running row must remain visible until the server settles it. */
export function runningFocusSession<T extends { status: string }>(sessions: readonly T[]): T | null {
  return sessions.find((session) => session.status === 'running') ?? null;
}

export function focusRemainingSeconds(endsAt: string, now: number): number {
  const end = Date.parse(endsAt);
  return Number.isFinite(end) ? Math.max(0, Math.ceil((end - now) / 1000)) : 0;
}

export function focusLevelProgress(points: number, level: number): number {
  // SQL levels are floor(sqrt(points / 100)) + 1, not a fixed 1000-point cycle.
  const current = Math.max(1, level);
  const floor = (current - 1) ** 2 * 100;
  const ceiling = current ** 2 * 100;
  return Math.min(100, Math.max(0, (points - floor) / (ceiling - floor) * 100));
}
