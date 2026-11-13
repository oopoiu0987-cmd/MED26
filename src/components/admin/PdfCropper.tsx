import { useRef, useState } from "react";
import { getBankPdfUrl } from "../../lib/pdfStorage";
import { useAction } from "../../lib/useAction";
import { ActionButton, Notice, inputCls } from "./ui";

export default function PdfCropper({
  pdfPath,
  onCrop,
}: {
  pdfPath: string;
  onCrop: (file: File) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [page, setPage] = useState(1);
  const [rendered, setRendered] = useState(false);
  const [pages, setPages] = useState(0);
  const [box, setBox] = useState({ x: 0, y: 0, w: 100, h: 100 });
  const act = useAction();
  const render = async () => {
    setRendered(false);
    await act.run(async () => {
      const pdf = await import("pdfjs-dist");
      const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
      pdf.GlobalWorkerOptions.workerSrc = worker.default;
      const url = await getBankPdfUrl(pdfPath, 60);
      if (!url) throw new Error("تعذّر تحميل ملف PDF.");
      const response = await fetch(url);
      if (!response.ok) throw new Error("تعذّر تحميل ملف PDF.");
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.byteLength > 20 * 1024 * 1024)
        throw new Error("الملف يتجاوز الحد المسموح.");
      const task = pdf.getDocument({ data: bytes, enableXfa: false });
      try {
        const doc = await task.promise;
        setPages(doc.numPages);
        if (page > doc.numPages) throw new Error("رقم الصفحة خارج الملف.");
        const source = await doc.getPage(page);
        const base = source.getViewport({ scale: 1 });
        const viewport = source.getViewport({
          scale: Math.min(2, 2400 / Math.max(base.width, base.height)),
        });
        const target = canvas.current;
        if (!target) throw new Error("تعذّرت معاينة الصفحة.");
        target.width = viewport.width;
        target.height = viewport.height;
        await source.render({ canvas: target, viewport }).promise;
        setRendered(true);
      } finally {
        await task.destroy();
      }
      return true;
    });
  };
  return (
    <section className="space-y-4 rounded-xl border border-border p-4">
      <h3 className="text-sm font-semibold">قصّ صورة من ملف PDF الأصلي</h3>
      <p className="text-xs leading-relaxed text-muted">
        تُعرض الصفحة محلياً دون ذكاء اصطناعي. حدّد مستطيلاً كنسبة من عرض الصفحة
        وارتفاعها، ثم راجع النص والصورة قبل الاعتماد. الملفات المشفّرة أو غير
        القابلة للرسم قد تحتاج صورة يدوية.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-2 text-sm">
          <span>الصفحة {pages ? `(١–${pages})` : ""}</span>
          <input
            className={inputCls}
            type="number"
            min={1}
            max={pages || 10000}
            value={page}
            onChange={(e) => {
              setPage(Math.max(1, Number(e.target.value)));
              setRendered(false);
            }}
          />
        </label>
        <ActionButton disabled={act.busy} onClick={render}>
          {act.busy ? "جارٍ عرض الصفحة…" : "عرض الصفحة"}
        </ActionButton>
      </div>
      {act.error && <Notice tone="error">{act.error}</Notice>}
      <div
        className={`relative overflow-hidden rounded-xl border border-border ${rendered ? "" : "hidden"}`}
        dir="ltr"
      >
        <canvas ref={canvas} className="w-full" />
        <div
          className="pointer-events-none absolute border-2 border-violet-500 bg-violet-500/15"
          style={{
            left: `${box.x}%`,
            top: `${box.y}%`,
            width: `${Math.min(box.w, 100 - box.x)}%`,
            height: `${Math.min(box.h, 100 - box.y)}%`,
          }}
        />
      </div>
      {rendered && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(
              [
                ["x", "البداية الأفقية"],
                ["y", "البداية الرأسية"],
                ["w", "العرض"],
                ["h", "الارتفاع"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="space-y-2 text-xs">
                <span>{label} %</span>
                <input
                  className={inputCls}
                  type="number"
                  min={key === "x" || key === "y" ? 0 : 1}
                  max={key === "x" || key === "y" ? 99 : 100}
                  value={box[key]}
                  onChange={(e) =>
                    setBox((b) => ({
                      ...b,
                      [key]: Math.max(
                        key === "x" || key === "y" ? 0 : 1,
                        Math.min(
                          key === "x" || key === "y" ? 99 : 100,
                          Number(e.target.value),
                        ),
                      ),
                    }))
                  }
                />
              </label>
            ))}
          </div>
          <ActionButton
            onClick={async () => {
              const source = canvas.current;
              if (!source) return;
              const target = document.createElement("canvas");
              target.width = Math.round(
                (source.width * Math.min(box.w, 100 - box.x)) / 100,
              );
              target.height = Math.round(
                (source.height * Math.min(box.h, 100 - box.y)) / 100,
              );
              target
                .getContext("2d")
                ?.drawImage(
                  source,
                  (source.width * box.x) / 100,
                  (source.height * box.y) / 100,
                  target.width,
                  target.height,
                  0,
                  0,
                  target.width,
                  target.height,
                );
              target.toBlob((blob) => {
                if (blob)
                  onCrop(
                    new File([blob], `page-${page}-crop.png`, {
                      type: "image/png",
                    }),
                  );
              }, "image/png");
            }}
          >
            استخدام الجزء المحدد
          </ActionButton>
        </>
      )}
    </section>
  );
}
