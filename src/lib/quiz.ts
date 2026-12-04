// Quiz RPC wrappers. Answers are only returned by these functions, and only for
// what the caller is allowed to see (see migration 0005).
import { supabase } from "./supabase";
import { UserError } from "./errors";

export interface PublicQuestion {
  id: string;
  bankId: string;
  position: number;
  body: string;
  choices: string[];
}

export interface AnswerResult {
  isCorrect: boolean;
  correctIndex: number;
  explanation: string;
}

export interface ResultItem {
  bankId?: string;
  topic?: string;
  questionId: string;
  position: number;
  body: string;
  choices: string[];
  selected: number | null;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string;
}

export interface ScoredResult {
  score: number;
  total: number;
  items: ResultItem[];
}

export interface ExamSession {
  attemptId: string;
  timeLimitSeconds: number;
  /** Seconds left, measured by the server at `fetchedAt` (client clock, ms). */
  remainingSeconds: number;
  fetchedAt: number;
  flags?: string[];
  answers: Record<string, number>;
  questions: PublicQuestion[];
}

const client = () => {
  if (!supabase) throw new UserError("الخدمة غير مهيأة.");
  return supabase;
};

function recordStudentActivity(action: string, entity: string, entityId?: string, details: Record<string, unknown> = {}) {
  if (!supabase) return;
  void Promise.resolve(supabase.rpc("record_user_activity", {
    p_action: action,
    p_entity: entity,
    p_entity_id: entityId ?? null,
    p_details: details,
  })).catch(() => undefined);
}

interface RawQuestion {
  id: string;
  bank_id: string;
  position: number;
  body: string;
  choices: string[];
}

const toQuestion = (r: RawQuestion): PublicQuestion => ({
  id: r.id,
  bankId: r.bank_id,
  position: r.position,
  body: r.body,
  choices: r.choices,
});

interface RawItem {
  bank_id?: string;
  topic?: string;
  question_id: string;
  position: number;
  body: string;
  choices: string[];
  selected: number | null;
  correct_index: number;
  is_correct: boolean;
  explanation: string;
}

const toItem = (r: RawItem): ResultItem => ({
  questionId: r.question_id,
  bankId: r.bank_id,
  topic: r.topic,
  position: r.position,
  body: r.body,
  choices: r.choices,
  selected: r.selected,
  correctIndex: r.correct_index,
  isCorrect: r.is_correct,
  explanation: r.explanation ?? "",
});

const toScored = (v: {
  score: number;
  total: number;
  items: RawItem[];
}): ScoredResult => ({
  score: v.score,
  total: v.total,
  items: (v.items ?? []).map(toItem),
});

const PAGE_SIZE = 500;

/** PostgREST caps rows per response; banks may contain more than that cap. */
async function allRows<T>(load: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await load(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

/** Public columns only. The answer columns are not granted to clients. */
export async function listPublicQuestions(
  bankId: string,
): Promise<PublicQuestion[]> {
  const rows = await allRows<RawQuestion>((from, to) => client()
    .from("questions")
    .select("id, bank_id, position, body, choices")
    .eq("bank_id", bankId)
    .order("position")
    .order("created_at")
    .order("id")
    .range(from, to));
  return rows.map(toQuestion);
}

export async function listPublicQuestionsByIds(
  ids: string[],
): Promise<PublicQuestion[]> {
  if (ids.length === 0) return [];
  const byId = new Map<string, PublicQuestion>();
  // Avoid URL limits when resuming a 1000-question guest draft.
  const unique = [...new Set(ids)];
  for (let offset = 0; offset < unique.length; offset += 100) {
    const { data, error } = await client()
      .from("questions")
      .select("id, bank_id, position, body, choices")
      .in("id", unique.slice(offset, offset + 100))
      .limit(100);
    if (error) throw error;
    for (const row of (data ?? []) as RawQuestion[]) byId.set(row.id, toQuestion(row));
  }
  return ids
    .map((id) => byId.get(id))
    .filter((q): q is PublicQuestion => Boolean(q));
}

/** Study feedback for one answer. Signed-in students also have their progress recorded. */
export async function checkAnswer(
  questionId: string,
  selected: number,
): Promise<AnswerResult> {
  const { data, error } = await client().rpc("check_answer", {
    p_question_id: questionId,
    p_selected: selected,
  });
  if (error) throw error;
  const r = data as {
    is_correct: boolean;
    correct_index: number;
    explanation: string;
  };
  recordStudentActivity("answer", "questions", questionId, { selected, is_correct: r.is_correct });
  return {
    isCorrect: r.is_correct,
    correctIndex: r.correct_index,
    explanation: r.explanation ?? "",
  };
}

interface RawSession {
  attempt_id: string;
  time_limit_seconds: number;
  remaining_seconds: number;
  flags?: string[];
  answers: Record<string, number>;
  questions: RawQuestion[];
}

export async function startExam(bankId: string): Promise<ExamSession> {
  const fetchedAt = Date.now();
  const { data, error } = await client().rpc("start_exam", {
    p_bank_id: bankId,
  });
  if (error) throw error;
  const r = data as RawSession;
  recordStudentActivity("start", "quiz_attempts", r.attempt_id, { bank_id: bankId, mode: "exam" });
  return {
    attemptId: r.attempt_id,
    timeLimitSeconds: r.time_limit_seconds,
    remainingSeconds: r.remaining_seconds,
    fetchedAt,
    answers: r.answers ?? {},
    flags: r.flags ?? [],
    questions: (r.questions ?? []).map(toQuestion),
  };
}

export async function saveExamAnswer(
  attemptId: string,
  questionId: string,
  selected: number,
): Promise<void> {
  const { error } = await client().rpc("save_exam_answer", {
    p_attempt_id: attemptId,
    p_question_id: questionId,
    p_selected: selected,
  });
  if (error) throw error;
  recordStudentActivity("answer", "quiz_attempts", attemptId, { question_id: questionId, selected });
}

export async function finishExam(attemptId: string): Promise<ScoredResult> {
  const { data, error } = await client().rpc("finish_exam", {
    p_attempt_id: attemptId,
  });
  if (error) throw error;
  const result = data as { score: number; total: number; items: RawItem[] };
  recordStudentActivity("finish", "quiz_attempts", attemptId, { score: result.score, total: result.total });
  return toScored(result);
}

/** Guest exam: scores the given questions and stores nothing. */
export async function scoreGuestExam(
  questionIds: string[],
  answers: Record<string, number>,
): Promise<ScoredResult> {
  const { data, error } = await client().rpc("score_guest_exam", {
    p_question_ids: questionIds,
    p_answers: answers,
  });
  if (error) throw error;
  return toScored(data as { score: number; total: number; items: RawItem[] });
}

/** Deep Dive (signed in): all questions with answers and explanations. */
export async function getDeepDive(bankId: string): Promise<ResultItem[]> {
  const { data, error } = await client().rpc("get_deep_dive", {
    p_bank_id: bankId,
  });
  if (error) throw error;
  return ((data as { items: RawItem[] }).items ?? []).map(toItem);
}

export async function loadRegisteredProgress(
  bankId: string,
): Promise<Map<string, { selected: number; isCorrect: boolean }>> {
  const rows = await allRows<{
    question_id: string;
    selected_index: number;
    is_correct: boolean;
  }>((from, to) => client()
    .from("progress")
    .select("question_id, selected_index, is_correct, questions!inner(bank_id)")
    .eq("questions.bank_id", bankId)
    .order("question_id")
    .range(from, to));
  return new Map(
    rows.map((r) => [
      r.question_id,
      { selected: r.selected_index, isCorrect: r.is_correct },
    ]),
  );
}

export async function loadRegisteredBookmarks(
  bankId: string,
): Promise<Set<string>> {
  const rows = await allRows<{ question_id: string }>((from, to) => client()
    .from("bookmarks")
    .select("question_id, questions!inner(bank_id)")
    .eq("questions.bank_id", bankId)
    .order("question_id")
    .range(from, to));
  return new Set(rows.map((r) => r.question_id));
}

export async function addBookmark(
  userId: string,
  questionId: string,
): Promise<void> {
  const { error } = await client()
    .from("bookmarks")
    .upsert({ user_id: userId, question_id: questionId }, { onConflict: "user_id,question_id", ignoreDuplicates: true });
  if (error) throw error;
  recordStudentActivity("bookmark_add", "questions", questionId);
}

export async function removeBookmark(
  userId: string,
  questionId: string,
): Promise<void> {
  const { error } = await client()
    .from("bookmarks")
    .delete()
    .eq("user_id", userId)
    .eq("question_id", questionId);
  if (error) throw error;
  recordStudentActivity("bookmark_remove", "questions", questionId);
}

/** Read saved feedback without creating another attempt or changing the review interval. */
export async function answerFeedback(
  questionId: string,
): Promise<AnswerResult> {
  const { data, error } = await client().rpc("answer_feedback", {
    p_question_id: questionId,
  });
  if (error) throw error;
  return {
    isCorrect: data.is_correct,
    correctIndex: data.correct_index,
    explanation: data.explanation ?? "",
  };
}
export async function startCustomExam(
  bankIds: string[],
  count: number,
  seconds: number,
  random: boolean,
): Promise<ExamSession> {
  const fetchedAt = Date.now();
  const { data, error } = await client().rpc("start_custom_exam", {
    p_bank_ids: bankIds,
    p_count: count,
    p_seconds: seconds,
    p_random: random,
  });
  if (error) throw error;
  const r = data as RawSession;
  recordStudentActivity("start", "quiz_attempts", r.attempt_id, { bank_ids: bankIds, mode: "custom" });
  return {
    attemptId: r.attempt_id,
    timeLimitSeconds: r.time_limit_seconds,
    remainingSeconds: r.remaining_seconds,
    fetchedAt,
    answers: r.answers ?? {},
    flags: r.flags ?? [],
    questions: (r.questions ?? []).map(toQuestion),
  };
}

export interface ExamAttemptRow {
  id: string;
  status: "in_progress" | "submitted";
  score: number;
  total: number;
  started_at: string;
  finished_at: string | null;
  abandoned: boolean;
}

export interface ExamStatus {
  open: {
    attempt_id: string;
    started_at: string;
    time_limit_seconds: number;
    remaining_seconds: number | null;
    answered: number;
    total: number;
  } | null;
  attempts: ExamAttemptRow[];
  stats: {
    attempt_count: number;
    completed_count: number;
    latest: { score: number; total: number } | null;
    best: { score: number; total: number } | null;
  };
}

/** Attempt history, the open attempt (if any), and stats for one bank. Signed-in students only. */
export async function examStatus(bankId: string): Promise<ExamStatus> {
  const { data, error } = await client().rpc("exam_status", { p_bank_id: bankId });
  if (error) throw error;
  return data as ExamStatus;
}

/** Closes the open exam for this bank. The attempt stays in history. Returns how many were closed. */
export async function abandonOpenExam(bankId: string): Promise<number> {
  const { data, error } = await client().rpc("abandon_open_exam", { p_bank_id: bankId });
  if (error) throw error;
  return typeof data === "number" ? data : 0;
}
