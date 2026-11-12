// Content access layer backed by Supabase. Row Level Security decides what each
// role can see, so these queries only request data; they do not filter by role.
import { supabase } from './supabase';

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
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('subjects')
    .select('id, title, description')
    .order('sort_order')
    .order('title');
  if (error) throw error;
  return ((data ?? []) as SubjectRow[]).map(toSubject);
}

export async function getSubject(subjectId: string): Promise<Subject | null> {
  if (!supabase || !isId(subjectId)) return null;
  const { data, error } = await supabase
    .from('subjects')
    .select('id, title, description')
    .eq('id', subjectId)
    .maybeSingle();
  if (error) throw error;
  return data ? toSubject(data as SubjectRow) : null;
}

export async function listLessons(subjectId: string): Promise<Lesson[]> {
  if (!supabase || !isId(subjectId)) return [];
  const { data, error } = await supabase
    .from('lessons')
    .select('id, subject_id, title')
    .eq('subject_id', subjectId)
    .order('sort_order')
    .order('title');
  if (error) throw error;
  return ((data ?? []) as LessonRow[]).map(toLesson);
}

export async function getLesson(lessonId: string): Promise<Lesson | null> {
  if (!supabase || !isId(lessonId)) return null;
  const { data, error } = await supabase
    .from('lessons')
    .select('id, subject_id, title')
    .eq('id', lessonId)
    .maybeSingle();
  if (error) throw error;
  return data ? toLesson(data as LessonRow) : null;
}

export async function listBanks(lessonId: string): Promise<QuestionBank[]> {
  if (!supabase || !isId(lessonId)) return [];
  const { data, error } = await supabase
    .from('question_banks')
    .select('id, lesson_id, title, question_count, pdf_path')
    .eq('lesson_id', lessonId)
    .order('sort_order')
    .order('title');
  if (error) throw error;
  return ((data ?? []) as BankRow[]).map(toBank);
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
  if (!supabase || !isId(bankId)) return null;
  const { data, error } = await supabase
    .from('question_banks')
    .select('id, lesson_id, title, description, pdf_path, question_count')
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
