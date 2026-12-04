// Student-facing catalog: always published content, even when staff use study pages.
// RLS remains the security boundary; explicit filters keep the student UI consistent.
import { supabase } from './supabase';
import { UserError } from './errors';
import type { Deck, Flashcard, CardReview, BankTask } from './platform';

async function collectRows<T>(request: (offset: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await request(offset);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}

export interface Subject {
  id: string;
  title: string;
  description?: string;
}

export interface Lesson {
  id: string;
  subjectId: string;
  title: string;
}

export interface QuestionBank {
  id: string;
  lessonId: string;
  title: string;
  questionCount: number;
  pdfPath: string | null;
}

interface SubjectRow {
  id: string;
  title: string;
  description: string | null;
}

interface LessonRow {
  id: string;
  subject_id: string;
  title: string;
}

interface BankRow {
  id: string;
  lesson_id: string;
  title: string;
  question_count: number;
  pdf_path: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (value: string) => UUID.test(value);

const toSubject = (r: SubjectRow): Subject => ({
  id: r.id,
  title: r.title,
  description: r.description ?? undefined,
});

const toLesson = (r: LessonRow): Lesson => ({ id: r.id, subjectId: r.subject_id, title: r.title });

const toBank = (r: BankRow): QuestionBank => ({
  id: r.id,
  lessonId: r.lesson_id,
  title: r.title,
  questionCount: r.question_count ?? 0,
  pdfPath: r.pdf_path,
});

export async function listSubjects(): Promise<Subject[]> {
  if (!supabase) throw new UserError('الخدمة غير مهيأة.');
  const data = await collectRows<SubjectRow>((offset) => supabase!
    .from('subjects')
    .select('id, title, description')
    .eq('is_published', true)
    .order('sort_order')
    .order('title')
    .order('id')
    .range(offset, offset + 999));
  return data.map(toSubject);
}

export async function getSubject(subjectId: string): Promise<Subject | null> {
  if (!supabase) throw new UserError('الخدمة غير مهيأة.');
  if (!isId(subjectId)) return null;
  const { data, error } = await supabase
    .from('subjects')
    .select('id, title, description')
    .eq('is_published', true)
    .eq('id', subjectId)
    .maybeSingle();
  if (error) throw error;
  return data ? toSubject(data as SubjectRow) : null;
}

export async function listLessons(subjectId: string): Promise<Lesson[]> {
  if (!supabase) throw new UserError('الخدمة غير مهيأة.');
  if (!isId(subjectId)) return [];
  const data = await collectRows<LessonRow>((offset) => supabase!
    .from('lessons')
    .select('id, subject_id, title, subjects!inner(is_published)')
    .eq('is_published', true)
    .eq('subjects.is_published', true)
    .eq('subject_id', subjectId)
    .order('sort_order')
    .order('title')
    .order('id')
    .range(offset, offset + 999));
  return data.map(toLesson);
}

export async function getLesson(lessonId: string): Promise<Lesson | null> {
  if (!supabase) throw new UserError('الخدمة غير مهيأة.');
  if (!isId(lessonId)) return null;
  const { data, error } = await supabase
    .from('lessons')
    .select('id, subject_id, title, subjects!inner(is_published)')
    .eq('is_published', true)
    .eq('subjects.is_published', true)
    .eq('id', lessonId)
    .maybeSingle();
  if (error) throw error;
  return data ? toLesson(data as LessonRow) : null;
}

export async function listBanks(lessonId: string): Promise<QuestionBank[]> {
  if (!supabase) throw new UserError('الخدمة غير مهيأة.');
  if (!isId(lessonId)) return [];
  const data = await collectRows<BankRow>((offset) => supabase!
    .from('question_banks')
    .select('id, lesson_id, title, question_count, pdf_path, lessons!inner(is_published, subjects!inner(is_published))')
    .eq('is_published', true)
    .eq('lessons.is_published', true)
    .eq('lessons.subjects.is_published', true)
    .eq('lesson_id', lessonId)
    .order('sort_order')
    .order('title')
    .order('id')
    .range(offset, offset + 999));
  return data.map(toBank);
}

export interface BankDetail {
  id: string;
  lessonId: string;
  title: string;
  description?: string;
  pdfPath: string | null;
  questionCount: number;
}

interface BankDetailRow {
  id: string;
  lesson_id: string;
  title: string;
  description: string | null;
  pdf_path: string | null;
  question_count: number;
}

export async function getBank(bankId: string): Promise<BankDetail | null> {
  if (!supabase) throw new UserError('الخدمة غير مهيأة.');
  if (!isId(bankId)) return null;
  const { data, error } = await supabase
    .from('question_banks')
    .select('id, lesson_id, title, description, pdf_path, question_count, lessons!inner(is_published, subjects!inner(is_published))')
    .eq('is_published', true)
    .eq('lessons.is_published', true)
    .eq('lessons.subjects.is_published', true)
    .eq('id', bankId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const r = data as BankDetailRow;
  return {
    id: r.id,
    lessonId: r.lesson_id,
    title: r.title,
    description: r.description ?? undefined,
    pdfPath: r.pdf_path,
    questionCount: r.question_count ?? 0,
  };
}

/** Unlike the staff editor, study pages never offer unpublished decks or ancestors. */
export async function listPublishedDecks(): Promise<Deck[]> {
  if (!supabase) throw new UserError('الخدمة غير مهيأة.');
  return collectRows<Deck>((offset) => supabase!.from('flashcard_decks')
    .select('id,lesson_id,title,is_published,lessons!inner(is_published,subjects!inner(is_published))')
    .eq('is_published', true).eq('lessons.is_published', true).eq('lessons.subjects.is_published', true)
    .order('created_at').order('id').range(offset, offset + 999));
}

export async function loadPublishedDeck(id: string, userId: string | null): Promise<{ cards: Flashcard[]; reviews: CardReview[] }> {
  if (!supabase) throw new UserError('الخدمة غير مهيأة.');
  if (!isId(id)) return { cards: [], reviews: [] };
  const [cards, reviews] = await Promise.all([
    collectRows<Flashcard>((offset) => supabase!.from('flashcards')
      .select('id,deck_id,front,back,position,flashcard_decks!inner(is_published,lessons!inner(is_published,subjects!inner(is_published)))')
      .eq('deck_id', id).eq('flashcard_decks.is_published', true)
      .eq('flashcard_decks.lessons.is_published', true).eq('flashcard_decks.lessons.subjects.is_published', true)
      .order('position').order('id').range(offset, offset + 999)),
    userId ? collectRows<CardReview>((offset) => supabase!.from('flashcard_reviews')
      .select('card_id,due_at,interval_days,flashcards!inner(deck_id)')
      .eq('user_id', userId).eq('flashcards.deck_id', id).order('card_id').range(offset, offset + 999)) : Promise.resolve([]),
  ]);
  return { cards, reviews };
}

/** Do not mask RPC/network failures with a partial fallback or invented zero counts. */
export async function listPublishedBankTasks(): Promise<BankTask[]> {
  if (!supabase) throw new UserError('الخدمة غير مهيأة.');
  const rows = await collectRows<{
    id: string; title: string; lesson_id: string; lesson_title: string;
    subject_id: string; subject_title: string; question_count: number | string | null;
  }>((offset) => supabase!.rpc('student_bank_catalog').range(offset, offset + 999));
  return rows.map((row) => ({
    id: row.id, title: row.title, lessonId: row.lesson_id, lessonTitle: row.lesson_title,
    subjectId: row.subject_id, subjectTitle: row.subject_title, questionCount: Number(row.question_count ?? 0),
  }));
}
