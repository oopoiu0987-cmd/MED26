// Content access layer. Phase 2 has no backend yet: every query resolves to empty data.
// Phase 3 replaces these bodies with Supabase queries; the page code stays the same.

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
}

export async function listSubjects(): Promise<Subject[]> {
  return [];
}

export async function getSubject(_subjectId: string): Promise<Subject | null> {
  return null;
}

export async function listLessons(_subjectId: string): Promise<Lesson[]> {
  return [];
}

export async function getLesson(_lessonId: string): Promise<Lesson | null> {
  return null;
}

export async function listBanks(_lessonId: string): Promise<QuestionBank[]> {
  return [];
}
