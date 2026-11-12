// Pure question validation and JSON import. Mirrors the checks in the replace_bank_questions SQL function.

export const IMPORT_LIMITS = {
  maxQuestions: 1000,
  maxBytes: 5 * 1024 * 1024,
  bodyMax: 5000,
  choiceMin: 2,
  choiceMax: 10,
  choiceTextMax: 1000,
  explanationMax: 5000,
} as const;

export interface DraftQuestion {
  body: string;
  choices: string[];
  correctIndex: number;
  explanation: string;
}

/** `line` is the 1-based question number; 0 means the whole file. */
export interface ImportIssue {
  line: number;
  message: string;
}

export interface ImportResult {
  questions: DraftQuestion[];
  issues: ImportIssue[];
}

/** Trims text fields. Does not validate; call validateDraft afterwards. */
export function normalizeDraft(d: DraftQuestion): DraftQuestion {
  return {
    body: d.body.trim(),
    choices: d.choices.map((c) => c.trim()),
    correctIndex: d.correctIndex,
    explanation: d.explanation.trim(),
  };
}

/** Returns a list of Arabic messages; an empty list means the question is valid. */
export function validateDraft(input: DraftQuestion): string[] {
  const d = normalizeDraft(input);
  const errors: string[] = [];
  if (!d.body) errors.push('نص السؤال مطلوب.');
  else if (d.body.length > IMPORT_LIMITS.bodyMax) errors.push(`نص السؤال يتجاوز ${IMPORT_LIMITS.bodyMax} حرفاً.`);

  const count = d.choices.length;
  if (count < IMPORT_LIMITS.choiceMin || count > IMPORT_LIMITS.choiceMax) {
    errors.push(`يجب أن يحتوي السؤال على من ${IMPORT_LIMITS.choiceMin} إلى ${IMPORT_LIMITS.choiceMax} خيارات.`);
  } else if (d.choices.some((c) => !c)) {
    errors.push('لا يمكن أن يكون أي خيار فارغاً.');
  } else if (d.choices.some((c) => c.length > IMPORT_LIMITS.choiceTextMax)) {
    errors.push(`طول الخيار يتجاوز ${IMPORT_LIMITS.choiceTextMax} حرفاً.`);
  }

  if (!Number.isInteger(d.correctIndex) || d.correctIndex < 0 || d.correctIndex >= count) {
    errors.push('حدّد الإجابة الصحيحة من بين الخيارات.');
  }
  if (d.explanation.length > IMPORT_LIMITS.explanationMax) {
    errors.push(`الشرح يتجاوز ${IMPORT_LIMITS.explanationMax} حرفاً.`);
  }
  return errors;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Parses an import file. Accepted shapes:
 *   [ { body, choices, correctIndex, explanation? }, ... ]
 *   { "questions": [ ... ] }
 * `correct_index` is accepted as an alias of `correctIndex`.
 */
export function parseQuestionJson(text: string, byteLength = new TextEncoder().encode(text).length): ImportResult {
  const fail = (message: string): ImportResult => ({ questions: [], issues: [{ line: 0, message }] });

  if (byteLength > IMPORT_LIMITS.maxBytes) return fail('حجم الملف يتجاوز 5 ميغابايت.');

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return fail('الملف ليس JSON صالحاً.');
  }

  const items: unknown[] | null = Array.isArray(parsed)
    ? parsed
    : isRecord(parsed) && Array.isArray(parsed.questions)
      ? parsed.questions
      : null;
  if (!items) return fail('يجب أن يكون الملف مصفوفة أسئلة، أو كائناً يحتوي على الحقل "questions".');
  if (items.length === 0) return fail('الملف لا يحتوي على أي سؤال.');
  if (items.length > IMPORT_LIMITS.maxQuestions) {
    return fail(`عدد الأسئلة يتجاوز الحد الأقصى ${IMPORT_LIMITS.maxQuestions}.`);
  }

  const questions: DraftQuestion[] = [];
  const issues: ImportIssue[] = [];

  items.forEach((raw, i) => {
    const line = i + 1;
    if (!isRecord(raw)) {
      issues.push({ line, message: 'العنصر ليس كائناً بحقول السؤال.' });
      return;
    }
    if (typeof raw.body !== 'string') {
      issues.push({ line, message: 'حقل body يجب أن يكون نصاً.' });
      return;
    }
    if (!Array.isArray(raw.choices) || raw.choices.some((c) => typeof c !== 'string')) {
      issues.push({ line, message: 'حقل choices يجب أن يكون قائمة نصوص.' });
      return;
    }
    if (raw.explanation !== undefined && raw.explanation !== null && typeof raw.explanation !== 'string') {
      issues.push({ line, message: 'حقل explanation يجب أن يكون نصاً.' });
      return;
    }
    const rawIndex = raw.correctIndex ?? raw.correct_index;
    const draft = normalizeDraft({
      body: raw.body,
      choices: raw.choices as string[],
      correctIndex: typeof rawIndex === 'number' ? rawIndex : Number.NaN,
      explanation: typeof raw.explanation === 'string' ? raw.explanation : '',
    });
    validateDraft(draft).forEach((message) => issues.push({ line, message }));
    questions.push(draft);
  });

  return { questions, issues };
}
