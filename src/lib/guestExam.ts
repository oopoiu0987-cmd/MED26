// Guest exam draft, kept in this browser so a reload resumes the timer and answers.
export interface GuestExamDraft {
  flags?: string[];
  startedAt: number;
  timeLimitSeconds: number;
  questionIds: string[];
  answers: Record<string, number>;
}

const key = (bankId: string) => `med26-guest-exam-${bankId}`;

export function loadGuestExam(bankId: string): GuestExamDraft | null {
  try {
    const raw = localStorage.getItem(key(bankId));
    if (!raw) return null;
    const d = JSON.parse(raw) as Partial<GuestExamDraft> | null;
    if (!d || typeof d !== "object") return null;
    if (
      typeof d.startedAt !== "number" ||
      !Number.isFinite(d.startedAt) ||
      d.startedAt <= 0 ||
      typeof d.timeLimitSeconds !== "number" ||
      !Number.isInteger(d.timeLimitSeconds) ||
      d.timeLimitSeconds < 0 ||
      d.timeLimitSeconds > 14400 ||
      !Array.isArray(d.questionIds) ||
      !d.answers ||
      typeof d.answers !== "object"
    ) {
      return null;
    }
    const ids = d.questionIds!;
    const uuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (
      !ids.length ||
      ids.length > 1000 ||
      ids.some((id) => typeof id !== "string" || !uuid.test(id)) ||
      new Set(ids).size !== ids.length
    )
      return null;
    if (
      Array.isArray(d.answers) ||
      Object.entries(d.answers!).some(
        ([id, value]) =>
          !ids.includes(id) ||
          !Number.isInteger(value) ||
          value < 0 ||
          value > 9,
      )
    )
      return null;
    if (
      d.flags &&
      (!Array.isArray(d.flags) || d.flags.some((id) => !ids.includes(id)))
    )
      return null;
    return d as GuestExamDraft;
  } catch {
    return null;
  }
}

export function saveGuestExam(bankId: string, draft: GuestExamDraft): void {
  try {
    localStorage.setItem(key(bankId), JSON.stringify(draft));
  } catch {
    // Storage unavailable: the exam still works for this page visit.
  }
}

export function clearGuestExam(bankId: string): void {
  try {
    localStorage.removeItem(key(bankId));
  } catch {
    // Nothing to clear.
  }
}
