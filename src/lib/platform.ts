import {throwPlatformError} from './platformErrors';
import { supabase } from "./supabase";
import { UserError } from "./errors";
import type { PublicQuestion } from "./quiz";

export function platformClient() {
  if (!supabase)
    throw new UserError("الخدمة غير مهيأة. أضف إعدادات Supabase أولاً.");
  return supabase;
}
export async function rpc<T>(
  name: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const { data, error } = await platformClient().rpc(name, args);
  if (error) throwPlatformError(error);
  return data as T;
}
export interface Topic {
  subject_id: string;
  subject_title: string;
  lesson_id: string;
  lesson_title: string;
  total: number;
  answered: number;
  correct: number;
}
export interface Dashboard {
  answered: number;
  correct: number;
  streak: number;
  due: number;
  topics: Topic[];
  weekly: { day: string; answered: number; correct: number }[];
  recent: {
    question_id: string;
    bank_id: string;
    bank_title: string;
    body: string;
    is_correct: boolean;
    answered_at: string;
  }[];
  continue: { bank_id: string; bank_title: string } | null;
}
export const getDashboard = () =>
  rpc<Dashboard>("student_dashboard", {
    p_timezone:
      Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Riyadh",
  });

export interface BankTask {
  id: string;
  title: string;
  lessonId: string;
  lessonTitle: string;
  subjectId: string;
  subjectTitle: string;
  questionCount: number;
}

interface BankTaskCatalogRow {
  id: string;
  title: string;
  lesson_id: string;
  lesson_title: string;
  subject_id: string;
  subject_title: string;
  question_count: number | string | null;
}

export async function getBankTaskCatalog(): Promise<BankTask[]> {
  const { data, error } = await platformClient().rpc('student_bank_catalog');
  if (!error) {
    return ((data ?? []) as BankTaskCatalogRow[]).map((row) => ({
      id: row.id,
      title: row.title,
      lessonId: row.lesson_id,
      lessonTitle: row.lesson_title,
      subjectId: row.subject_id,
      subjectTitle: row.subject_title,
      questionCount: Number(row.question_count ?? 0),
    }));
  }

  // Keep the checklist usable if PostgREST has a stale RPC schema cache.
  const [subjects, lessons, banks] = await Promise.all([
    platformClient().from('subjects').select('id,title').eq('is_published', true).order('sort_order').limit(1000),
    platformClient().from('lessons').select('id,title,subject_id').eq('is_published', true).order('sort_order').limit(1000),
    platformClient().from('question_banks').select('id,title,lesson_id').eq('is_published', true).order('sort_order').limit(1000),
  ]);
  if (subjects.error || lessons.error || banks.error) throwPlatformError(error);
  const subjectById = new Map((subjects.data ?? []).map((row) => [row.id, row.title]));
  const lessonById = new Map((lessons.data ?? []).map((row) => [row.id, row]));
  return (banks.data ?? []).flatMap((bank) => {
    const lesson = lessonById.get(bank.lesson_id);
    if (!lesson || !subjectById.has(lesson.subject_id)) return [];
    return [{ id: bank.id, title: bank.title, lessonId: lesson.id, lessonTitle: lesson.title, subjectId: lesson.subject_id, subjectTitle: subjectById.get(lesson.subject_id)!, questionCount: 0 }];
  });
}

export async function getCompletedBankTasks(): Promise<string[]> {
  const { data, error } = await platformClient().from('student_bank_tasks').select('bank_id').limit(1000);
  if (error) throwPlatformError(error);
  return (data ?? []).map((row) => row.bank_id as string);
}

export async function setBankTaskCompleted(bankId: string, completed: boolean): Promise<void> {
  if (completed) {
    const { error } = await platformClient().from('student_bank_tasks').upsert({ bank_id: bankId }, { onConflict: 'user_id,bank_id' });
    if (error) throwPlatformError(error);
  } else {
    const { error } = await platformClient().from('student_bank_tasks').delete().eq('bank_id', bankId);
    if (error) throwPlatformError(error);
  }
}
export interface QueueQuestion extends PublicQuestion {
  wrong: boolean;
  saved: boolean;
  difficult: boolean;
  due: boolean;
}
export async function getReviewQueue(): Promise<QueueQuestion[]> {
  const rows = await rpc<
    {
      id: string;
      bank_id: string;
      position: number;
      body: string;
      choices: string[];
      wrong: boolean;
      saved: boolean;
      difficult: boolean;
      due: boolean;
    }[]
  >("review_queue");
  return rows.map((q) => ({ ...q, bankId: q.bank_id }));
}
export const markDifficult = (id: string, value: boolean) =>
  rpc<void>("mark_difficult", { p_question: id, p_value: value });
export interface ExamBank {
  id: string;
  title: string;
  lesson_id: string;
  lesson_title: string;
  subject_id: string;
  subject_title: string;
  count: number;
}
export const getExamCatalog = () => rpc<ExamBank[]>("exam_catalog");
export interface Deck {
  id: string;
  lesson_id: string;
  title: string;
  is_published: boolean;
}
export interface Flashcard {
  id: string;
  deck_id: string;
  front: string;
  back: string;
  position: number;
}
export interface CardReview {
  card_id: string;
  due_at: string;
  interval_days: number;
}
export async function listDecks(): Promise<Deck[]> {
  const { data, error } = await platformClient()
    .from("flashcard_decks")
    .select("id,lesson_id,title,is_published")
    .order("created_at")
    .limit(500);
  if (error) throwPlatformError(error);
  return data ?? [];
}
export async function loadDeck(
  id: string,
  signedIn: boolean,
): Promise<{ cards: Flashcard[]; reviews: CardReview[] }> {
  const [cards, reviews] = await Promise.all([
    platformClient()
      .from("flashcards")
      .select("id,deck_id,front,back,position")
      .eq("deck_id", id)
      .order("position")
      .limit(1000),
    signedIn
      ? platformClient()
          .from("flashcard_reviews")
          .select("card_id,due_at,interval_days,flashcards!inner(deck_id)")
          .eq("flashcards.deck_id", id)
          .limit(1000)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (cards.error) throw cards.error;
  if (reviews.error) throw reviews.error;
  return { cards: cards.data ?? [], reviews: reviews.data ?? [] };
}
export const gradeCard = (id: string, grade: number) =>
  rpc<void>("review_flashcard", { p_card: id, p_grade: grade });
export const archiveQuestions = (ids: string[], archive = true) =>
  rpc<void>("archive_questions", { p_ids: ids, p_archive: archive });
