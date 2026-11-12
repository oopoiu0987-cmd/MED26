// Storage access for question-bank PDFs. The bucket is private; staff write, and
// readers get short-lived signed URLs only when the bank is visible (see 0003 + 0004).
import { supabase } from './supabase';
import { PDF_BUCKET } from './pdfRules';

/** Returns a signed URL valid for `expiresIn` seconds, or null if the PDF is not accessible. */
export async function getBankPdfUrl(pdfPath: string, expiresIn = 300): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.storage.from(PDF_BUCKET).createSignedUrl(pdfPath, expiresIn);
  if (error) return null;
  return data.signedUrl;
}
