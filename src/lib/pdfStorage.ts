// Question-bank PDFs live in a PRIVATE Storage bucket. Only staff can write;
// anyone can read a PDF only when its bank is published (see migration 0003).
// Students receive short-lived signed URLs; the bucket is never public.
import { supabase } from './supabase';

export const PDF_BUCKET = 'question-pdfs';
export const MAX_PDF_BYTES = 20 * 1024 * 1024;

/** Builds a collision-free, ASCII-only storage path: `<bankId>/<uuid>-<safe-name>.pdf`. */
export function buildPdfPath(bankId: string, filename: string): string {
  const base = filename
    .replace(/\.pdf$/i, '')
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^[._-]+/, '')
    .slice(0, 80);
  return `${bankId}/${crypto.randomUUID()}-${base || 'bank'}.pdf`;
}

/** Client-side pre-check only; the bucket enforces the same type and size limits. */
export function validatePdf(file: File): string | null {
  if (file.type !== 'application/pdf') return 'الملف ليس بصيغة PDF.';
  if (file.size > MAX_PDF_BYTES) return 'حجم الملف يتجاوز 20 ميغابايت.';
  return null;
}

/** Returns a signed URL valid for `expiresIn` seconds, or null if the PDF is not accessible. */
export async function getBankPdfUrl(pdfPath: string, expiresIn = 300): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.storage.from(PDF_BUCKET).createSignedUrl(pdfPath, expiresIn);
  if (error) return null;
  return data.signedUrl;
}
