import {throwPlatformError} from './platformErrors';
import { platformClient } from "./platform";
import { UserError } from "./errors";

export const IMAGE_CATEGORIES = [
  "Histology",
  "Anatomy",
  "Pathology",
  "Radiology",
  "ECG",
  "Clinical photograph",
  "Medical graph",
] as const;
export interface QuestionImage {
  id: string;
  question_id: string;
  kind: "question" | "explanation";
  path: string;
  alt: string;
  category: string;
}
export async function listImages(
  questionId: string,
  kind?: "question" | "explanation",
): Promise<QuestionImage[]> {
  let query = platformClient()
    .from("question_media")
    .select("id,question_id,kind,path,alt,category")
    .eq("question_id", questionId)
    .order("created_at");
  if (kind) query = query.eq("kind", kind);
  const { data, error } = await query;
  if (error) throwPlatformError(error);
  return data ?? [];
}
export async function imageUrl(path: string) {
  const { data, error } = await platformClient()
    .storage.from("question-images")
    .createSignedUrl(path, 60);
  if (error) throwPlatformError(error);
  return data.signedUrl;
}
/** Decode locally and re-encode: rejects SVG/HTML, strips EXIF and embedded metadata. */
export async function prepareImage(file: File): Promise<Blob> {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 8 * 1024 * 1024
  )
    throw new UserError("اختر PNG أو JPEG أو WebP بحجم أقصى ٨ ميغابايت.");
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width * bitmap.height > 32000000)
      throw new UserError("الصورة كبيرة جداً. قصّ الجزء المطلوب أولاً.");
    const scale = Math.min(1, 2560 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new UserError("تعذّرت معالجة الصورة.");
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new UserError("تعذّر تجهيز الصورة."))),
        "image/webp",
        0.92,
      ),
    );
  } finally {
    bitmap.close();
  }
}
export async function uploadImage(
  qid: string,
  file: File,
  kind: "question" | "explanation",
  alt: string,
  category: string,
  replaceId?: string,
): Promise<void> {
  if (!alt.trim()) throw new UserError("أضف وصفاً للصورة.");
  const blob = await prepareImage(file);
  const client = platformClient();
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) throw new UserError("سجّل الدخول مجدداً.");
  const path = `${qid}/${crypto.randomUUID()}.webp`;
  const { error } = await client.storage
    .from("question-images")
    .upload(path, blob, { contentType: "image/webp", upsert: false });
  if (error) throwPlatformError(error);
  const saved = await client
    .from("question_media")
    .insert({
      question_id: qid,
      kind,
      path,
      alt: alt.trim(),
      category,
      verified_by: user.id,
    });
  if (saved.error) {
    await client.storage.from("question-images").remove([path]);
    throw saved.error;
  }
  if (replaceId) await removeImage(replaceId);
}
export async function removeImage(id: string): Promise<void> {
  const { data, error } = await platformClient()
    .from("question_media")
    .delete()
    .eq("id", id)
    .select("path")
    .single();
  if (error) throwPlatformError(error);
  const removed = await platformClient()
    .storage.from("question-images")
    .remove([data.path]);
  if (removed.error)
    throw new UserError("فُصلت الصورة؛ تعذّر حذف الملف غير المرتبط من التخزين.");
}
