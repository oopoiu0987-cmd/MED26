// Guest exam draft, kept in this browser so a reload resumes the timer and answers.
export interface GuestExamDraft {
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
    const d = JSON.parse(raw) as Partial<GuestExamDraft>;
    if (
      typeof d.startedAt !== 'number' ||
      typeof d.timeLimitSeconds !== 'number' ||
      !Array.isArray(d.questionIds) ||
      !d.answers ||
      typeof d.answers !== 'object'
    ) {
      return null;
    }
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
