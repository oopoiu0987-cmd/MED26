import { useEffect, useState } from 'react';
import { getBankPdfUrl } from '../../lib/pdfStorage';
import { displayPdfName } from '../../lib/pdfRules';
import { ActionButton, LoadingBlock, Notice } from '../admin/ui';
import { useAuth } from '../../lib/auth';

/** Inline PDF viewer with a download button. URLs are short-lived signed links. */
export default function PdfPanel({ pdfPath, bankTitle }: { pdfPath: string; bankTitle: string }) {
  const { ready, user } = useAuth();
  const [viewUrl, setViewUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const fileName = `${bankTitle}.pdf`;

  useEffect(() => {
    let active = true;
    setFailed(false);
    setViewUrl(null);
    setDownloadUrl(null);
    if (!ready) return () => { active = false; };
    getBankPdfUrl(pdfPath, 600).then((url) => {
      if (!active) return;
      setViewUrl(url);
      setFailed(!url);
    }).catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
    };
  }, [pdfPath, reload, ready, user?.id]);

  const download = async () => {
    // Open synchronously during the click: opening after await is blocked on mobile browsers.
    const popup = window.open('about:blank', '_blank');
    if (popup) popup.opener = null;
    setDownloading(true);
    try {
      const url = await getBankPdfUrl(pdfPath, 120, fileName);
      if (url) {
        setDownloadUrl(url);
        if (popup) popup.location.replace(url);
      } else {
        popup?.close();
        setFailed(true);
      }
    } catch {
      popup?.close();
      setFailed(true);
    } finally { setDownloading(false); }
  };

  return (
    <section aria-labelledby="pdf-title" className="space-y-4 rounded-3xl glass-panel p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id="pdf-title" className="text-lg font-semibold">
            ملف PDF
          </h2>
          <p className="truncate text-sm text-muted">{displayPdfName(pdfPath)}</p>
        </div>
        <div className="flex gap-2">
          {viewUrl && (
            <a
              href={viewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full border border-border px-4 py-2 text-xs font-semibold transition hover:border-accent/60 hover:text-accent"
            >
              فتح في نافذة
            </a>
          )}
          <ActionButton size="sm" variant="primary" disabled={downloading} onClick={download}>
            {downloading ? 'جارٍ التحضير…' : 'تنزيل'}
          </ActionButton>
          {viewUrl && <ActionButton size="sm" onClick={() => setReload((r) => r + 1)}>تحديث الرابط</ActionButton>}
          {downloadUrl && <a href={downloadUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-accent">رابط التنزيل المباشر</a>}
        </div>
      </div>

      {failed && <Notice tone="error">تعذّر تحميل الملف. <ActionButton size="sm" onClick={() => setReload((r) => r + 1)}>إعادة تحميل الملف</ActionButton></Notice>}
      {!viewUrl && !failed && <LoadingBlock label="جارٍ تحميل الملف…" />}
      {viewUrl && (
        <iframe
          src={viewUrl}
          title={`ملف ${bankTitle}`}
          className="h-[70vh] min-h-[420px] w-full rounded-2xl border border-border bg-bg"
        />
      )}
    </section>
  );
}
