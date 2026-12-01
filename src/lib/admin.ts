// Staff-only data operations. Every call is authorized by RLS on the server; the client
// checks here are for user feedback only. Deletes remove the database row first and
// storage objects second, so a failed storage step never loses database content.
import type { Role } from './auth';
import { supabase } from './supabase';
import { buildPdfPath, PDF_BUCKET, validatePdf } from './pdfRules';
import type { DraftQuestion } from './questionImport';
import { moveId, type Direction } from './ordering';
import { UserError } from './errors';

export interface TitleValues {
  title: string;
  description: string;
}

export interface AdminSubject {
  id: string;
  title: string;
  description: string;
  sortOrder: number;
  isPublished: boolean;
}

export interface AdminLesson {
  id: string;
  subjectId: string;
  title: string;
  sortOrder: number;
  isPublished: boolean;
  bankCount: number;
}

export interface AdminBank {
  id: string;
  lessonId: string;
  title: string;
  description: string;
  sortOrder: number;
  isPublished: boolean;
  pdfPath: string | null;
  questionCount: number;
}

export interface AdminQuestion {
  archivedAt?: string|null;
  id: string;
  bankId: string;
  position: number;
  body: string;
  choices: string[];
  correctIndex: number;
  explanation: string;
}

export interface AdminProfile {
  id: string;
  email: string | null;
  fullName: string | null;
  role: Role;
}

export interface WriteResult {
  /** Storage paths that could not be removed. They are unreferenced and can be cleaned up later. */
  orphanedPdfs: string[];
}

type Table = 'subjects' | 'lessons' | 'question_banks' | 'questions';

const client = () => {
  if (!supabase) throw new UserError('الخدمة غير مهيأة.');
  return supabase;
};

/** Throws if the write touched no row (missing, or hidden by RLS). */
function assertChanged(rows: unknown[] | null, error: unknown): void {
  if (error) throw error;
  if (!rows || rows.length === 0) throw new UserError('لم يتم العثور على العنصر، أو ليست لديك صلاحية تعديله.');
}

async function nextOrder(table: Table, column: string, scope?: { column: string; value: string }): Promise<number> {
  let q = client().from(table).select(column).order(column, { ascending: false }).limit(1);
  if (scope) q = q.eq(scope.column, scope.value);
  const { data, error } = await q;
  if (error) throw error;
  const top = (data as unknown as Record<string, number>[] | null)?.[0];
  return top ? top[column] + 1 : 0;
}

async function updateRow(table: Table, id: string, patch: Record<string, unknown>): Promise<void> {
  const { data, error } = await client().from(table).update(patch).eq('id', id).select('id');
  assertChanged(data, error);
}

async function deleteRow(table: Table, id: string): Promise<void> {
  const { data, error } = await client().from(table).delete().eq('id', id).select('id');
  assertChanged(data, error);
}

/** Removes storage objects. Returns the paths that failed, instead of throwing. */
export async function removePdfs(paths: string[]): Promise<string[]> {
  const unique = [...new Set(paths.filter(Boolean))];
  if (unique.length === 0) return [];
  const { error } = await client().storage.from(PDF_BUCKET).remove(unique);
  return error ? unique : [];
}

const pdfPathsOf = (banks: { pdf_path: string | null }[] | null | undefined): string[] =>
  (banks ?? []).map((b) => b.pdf_path).filter((p): p is string => Boolean(p));

/** Writes sort order for a list in the given id order. */
async function saveOrder(table: Table, column: 'sort_order' | 'position', orderedIds: string[]): Promise<void> {
  const results = await Promise.all(
    orderedIds.map((id, index) => client().from(table).update({ [column]: index }).eq('id', id).select('id')),
  );
  for (const r of results) assertChanged(r.data, r.error);
}

/** Moves one item up or down by swapping it with its neighbour in the currently displayed order. */
export async function moveItem(
  table: Table,
  column: 'sort_order' | 'position',
  displayedIds: string[],
  index: number,
  direction: Direction,
): Promise<void> {
  const next = moveId(displayedIds, index, direction);
  if (!next) return;
  await saveOrder(table, column, next);
}

// ---------- Subjects ----------

interface SubjectRow {
  id: string;
  title: string;
  description: string | null;
  sort_order: number;
  is_published: boolean;
}

const toSubject = (r: SubjectRow): AdminSubject => ({
  id: r.id,
  title: r.title,
  description: r.description ?? '',
  sortOrder: r.sort_order,
  isPublished: r.is_published,
});

export async function listAdminSubjects(): Promise<AdminSubject[]> {
  const { data, error } = await client()
    .from('subjects')
    .select('id, title, description, sort_order, is_published')
    .order('sort_order')
    .order('title');
  if (error) throw error;
  return ((data ?? []) as SubjectRow[]).map(toSubject);
}

export async function createSubject(v: TitleValues): Promise<void> {
  const sort_order = await nextOrder('subjects', 'sort_order');
  const { error } = await client()
    .from('subjects')
    .insert({ title: v.title, description: v.description || null, sort_order, is_published: false });
  if (error) throw error;
}

export async function updateSubject(id: string, v: TitleValues): Promise<void> {
  await updateRow('subjects', id, { title: v.title, description: v.description || null });
}

export async function setSubjectPublished(id: string, published: boolean): Promise<void> {
  await updateRow('subjects', id, { is_published: published });
}

export async function deleteSubject(id: string): Promise<WriteResult> {
  const { data, error } = await client()
    .from('subjects')
    .select('lessons(question_banks(pdf_path))')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  const lessons = (data as { lessons: { question_banks: { pdf_path: string | null }[] }[] } | null)?.lessons ?? [];
  const paths = lessons.flatMap((l) => pdfPathsOf(l.question_banks));

  await deleteRow('subjects', id);
  return { orphanedPdfs: await removePdfs(paths) };
}

// ---------- Lessons ----------

interface LessonRow {
  id: string;
  subject_id: string;
  title: string;
  sort_order: number;
  is_published: boolean;
  question_banks: { count: number }[];
}

export async function listAdminLessons(subjectId: string): Promise<AdminLesson[]> {
  const { data, error } = await client()
    .from('lessons')
    .select('id, subject_id, title, sort_order, is_published, question_banks(count)')
    .eq('subject_id', subjectId)
    .order('sort_order')
    .order('title');
  if (error) throw error;
  return ((data ?? []) as LessonRow[]).map((r) => ({
    id: r.id,
    subjectId: r.subject_id,
    title: r.title,
    sortOrder: r.sort_order,
    isPublished: r.is_published,
    bankCount: r.question_banks?.[0]?.count ?? 0,
  }));
}

export async function createLesson(subjectId: string, v: TitleValues): Promise<void> {
  const sort_order = await nextOrder('lessons', 'sort_order', { column: 'subject_id', value: subjectId });
  const { error } = await client()
    .from('lessons')
    .insert({ subject_id: subjectId, title: v.title, sort_order, is_published: false });
  if (error) throw error;
}

export async function updateLesson(id: string, v: TitleValues): Promise<void> {
  await updateRow('lessons', id, { title: v.title });
}

export async function setLessonPublished(id: string, published: boolean): Promise<void> {
  await updateRow('lessons', id, { is_published: published });
}

export async function deleteLesson(id: string): Promise<WriteResult> {
  const { data, error } = await client()
    .from('lessons')
    .select('question_banks(pdf_path)')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  const paths = pdfPathsOf((data as { question_banks: { pdf_path: string | null }[] } | null)?.question_banks);

  await deleteRow('lessons', id);
  return { orphanedPdfs: await removePdfs(paths) };
}

// ---------- Question banks ----------

interface BankRow {
  id: string;
  lesson_id: string;
  title: string;
  description: string | null;
  sort_order: number;
  is_published: boolean;
  pdf_path: string | null;
  question_count: number;
}

const toBank = (r: BankRow): AdminBank => ({
  id: r.id,
  lessonId: r.lesson_id,
  title: r.title,
  description: r.description ?? '',
  sortOrder: r.sort_order,
  isPublished: r.is_published,
  pdfPath: r.pdf_path,
  questionCount: r.question_count ?? 0,
});

const BANK_COLUMNS = 'id, lesson_id, title, description, sort_order, is_published, pdf_path, question_count';

export async function listAdminBanks(lessonId: string): Promise<AdminBank[]> {
  const { data, error } = await client()
    .from('question_banks')
    .select(BANK_COLUMNS)
    .eq('lesson_id', lessonId)
    .order('sort_order')
    .order('title');
  if (error) throw error;
  return ((data ?? []) as BankRow[]).map(toBank);
}

export async function getAdminBank(id: string): Promise<AdminBank | null> {
  const { data, error } = await client().from('question_banks').select(BANK_COLUMNS).eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? toBank(data as BankRow) : null;
}

export async function createBank(lessonId: string, v: TitleValues): Promise<void> {
  const sort_order = await nextOrder('question_banks', 'sort_order', { column: 'lesson_id', value: lessonId });
  const { error } = await client()
    .from('question_banks')
    .insert({ lesson_id: lessonId, title: v.title, description: v.description || null, sort_order, is_published: false });
  if (error) throw error;
}

export async function updateBank(id: string, v: TitleValues): Promise<void> {
  await updateRow('question_banks', id, { title: v.title, description: v.description || null });
}

/** Publishing requires at least one question or a PDF, so students never see an empty bank. */
export async function setBankPublished(id: string, published: boolean): Promise<void> {
  if (published) {
    const bank = await getAdminBank(id);
    if (!bank) throw new UserError('البنك غير موجود.');
    if (bank.questionCount === 0 && !bank.pdfPath) {
      throw new UserError('أضف سؤالاً أو ملف PDF قبل نشر البنك.');
    }
  }
  await updateRow('question_banks', id, { is_published: published });
}

export async function deleteBank(id: string): Promise<WriteResult> {
  const { data, error } = await client().from('question_banks').select('pdf_path').eq('id', id).maybeSingle();
  if (error) throw error;
  const path = (data as { pdf_path: string | null } | null)?.pdf_path;

  await deleteRow('question_banks', id);
  return { orphanedPdfs: await removePdfs(path ? [path] : []) };
}

/**
 * Uploads a PDF straight from the device to the private bucket, then points the bank at it.
 * If the database update fails, the new object is removed so nothing is left unreferenced.
 * The previous PDF is removed only after the new path is saved.
 */
export async function attachBankPdf(bankId: string, file: File): Promise<WriteResult> {
  const problem = validatePdf(file);
  if (problem) throw new UserError(problem);

  const bank = await getAdminBank(bankId);
  if (!bank) throw new UserError('البنك غير موجود.');

  const path = buildPdfPath(bankId, file.name, crypto.randomUUID());
  const { error: uploadError } = await client()
    .storage.from(PDF_BUCKET)
    .upload(path, file, { contentType: 'application/pdf', upsert: false });
  if (uploadError) throw uploadError;

  const { data, error } = await client()
    .from('question_banks')
    .update({ pdf_path: path })
    .eq('id', bankId)
    .select('id');
  if (error || !data || data.length === 0) {
    await removePdfs([path]);
    assertChanged(data, error);
  }

  const previous = bank.pdfPath;
  return { orphanedPdfs: previous ? await removePdfs([previous]) : [] };
}

/** Detaches the PDF from the bank first, then deletes the object. */
export async function detachBankPdf(bankId: string): Promise<WriteResult> {
  const bank = await getAdminBank(bankId);
  if (!bank) throw new UserError('البنك غير موجود.');
  if (!bank.pdfPath) return { orphanedPdfs: [] };

  await updateRow('question_banks', bankId, { pdf_path: null });
  return { orphanedPdfs: await removePdfs([bank.pdfPath]) };
}

// ---------- Questions ----------

interface QuestionRow {
  archived_at?: string|null;
  id: string;
  bank_id: string;
  position: number;
  body: string;
  choices: string[];
  correct_index: number;
  explanation: string | null;
}

const toQuestion = (r: QuestionRow): AdminQuestion => ({
  id: r.id,
  bankId: r.bank_id,
  position: r.position,
  body: r.body,
  choices: r.choices,
  correctIndex: r.correct_index,
  archivedAt: r.archived_at,
  explanation: r.explanation ?? '',
});

export async function listQuestions(bankId: string): Promise<AdminQuestion[]> {
  // Answers come back only through this staff-only RPC (see migration 0005).
  const { data, error } = await client().rpc('staff_list_questions', { p_bank_id: bankId });
  if (error) throw error;
  return ((data ?? []) as QuestionRow[]).map(toQuestion);
}

export async function createQuestion(bankId: string, d: DraftQuestion): Promise<void> {
  const { error } = await client().rpc('staff_save_question', {
    p_bank_id: bankId,
    p_question_id: null,
    p_body: d.body,
    p_choices: d.choices,
    p_correct_index: d.correctIndex,
    p_explanation: d.explanation,
  });
  if (error) throw error;
}

export async function updateQuestion(id: string, bankId: string, d: DraftQuestion): Promise<void> {
  const { error } = await client().rpc('staff_save_question', {
    p_bank_id: bankId,
    p_question_id: id,
    p_body: d.body,
    p_choices: d.choices,
    p_correct_index: d.correctIndex,
    p_explanation: d.explanation,
  });
  if (error) throw error;
}

/**
 * Deletes a question. Student progress and bookmarks on it are removed too (ON DELETE CASCADE),
 * so the UI asks for confirmation first.
 */
export async function deleteQuestion(id: string): Promise<void> {
  const { error } = await client().rpc('archive_questions', { p_ids: [id], p_archive: true });
  if (error) throw error;
}

/** Atomic import through the replace_bank_questions RPC. Returns the number of questions written. */
export async function importQuestions(bankId: string, drafts: DraftQuestion[], mode: 'append' | 'replace'): Promise<number> {
  const { data, error } = await client().rpc('replace_bank_questions', {
    p_bank_id: bankId,
    p_items: drafts.map((d) => ({
      body: d.body,
      choices: d.choices,
      correct_index: d.correctIndex,
      explanation: d.explanation || null,
    })),
    p_mode: mode,
  });
  if (error) throw error;
  return typeof data === 'number' ? data : drafts.length;
}

// ---------- Team (owner only; enforced by set_user_role in the database) ----------

export async function listProfiles(): Promise<AdminProfile[]> {
  const { data, error } = await client()
    .from('profiles')
    .select('id, email, full_name, role')
    .order('created_at');
  if (error) throw error;
  return ((data ?? []) as { id: string; email: string | null; full_name: string | null; role: Role }[]).map((r) => ({
    id: r.id,
    email: r.email,
    fullName: r.full_name,
    role: r.role,
  }));
}

export async function setUserRole(userId: string, role: 'admin' | 'student'): Promise<true> {
  const { error } = await client().rpc('set_user_role', { target_user: userId, new_role: role });
  if (error) throw error;
  // The RPC returns void, so expose an explicit success value to useAction callers.
  return true;
}

export async function removeUserFromSite(userId: string): Promise<true> {
  const { error } = await client().rpc('remove_user_from_site', { target_user: userId });
  if (error) throw error;
  return true;
}
