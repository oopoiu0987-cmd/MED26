// Pure PDF rules shared by the UI and tests. No Supabase imports here.
export const PDF_BUCKET = 'question-pdfs';
export const MAX_PDF_BYTES = 20 * 1024 * 1024;

export function validatePdf(file: { type: string; size: number }): string | null {
  if (file.type !== 'application/pdf') return 'الملف ليس بصيغة PDF.';
  if (file.size <= 0) return 'الملف فارغ.';
  if (file.size > MAX_PDF_BYTES) return 'حجم الملف يتجاوز 20 ميغابايت.';
  return null;
}

/**
 * Builds an ASCII-only storage path `<bankId>/<uuid>-<safe-name>.pdf`.
 * The bank prefix is required by the database check on question_banks.pdf_path.
 */
export function buildPdfPath(bankId: string, filename: string, uniqueId: string): string {
  const base = filename
    .replace(/\.pdf$/i, '')
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/\.{2,}/g, '.')
    .replace(/^[._-]+/, '')
    .slice(0, 80);
  return `${bankId}/${uniqueId}-${base || 'bank'}.pdf`;
}

/** Last path segment without the leading unique id, for display. */
export function displayPdfName(path: string): string {
  const file = path.split('/').pop() ?? path;
  return file.replace(/^[0-9a-f-]{36}-/i, '');
}
