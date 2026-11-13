import { lazy, Suspense, useEffect, useState } from "react";
import Modal from "../Modal";
import ConfirmDialog from "../ConfirmDialog";
import QuestionImages from "../quiz/QuestionImages";
import {
  IMAGE_CATEGORIES,
  listImages,
  uploadImage,
  removeImage,
} from "../../lib/images";
import { platformClient } from "../../lib/platform";
import type { AdminQuestion } from "../../lib/admin";
import { useAsync } from "../../lib/useAsync";
import { useAction } from "../../lib/useAction";
import { ActionButton, LoadingBlock, Notice, inputCls } from "./ui";
const PdfCropper = lazy(() => import("./PdfCropper"));

export default function QuestionAssetsModal({
  question,
  pdfPath,
  onClose,
}: {
  question: AdminQuestion;
  pdfPath: string | null;
  onClose: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [kind, setKind] = useState<"question" | "explanation">("question");
  const [alt, setAlt] = useState("");
  const [category, setCategory] = useState<string>("Histology");
  const [verified, setVerified] = useState(false);
  const [replace, setReplace] = useState("");
  const [remove, setRemove] = useState("");
  const [highYield, setHighYield] = useState("");
  const [rationales, setRationales] = useState<string[]>(
    question.choices.map(() => ""),
  );
  const [saved, setSaved] = useState(false);
  const [version, setVersion] = useState(0);
  const act = useAction();
  const images = useAsync(
    () => listImages(question.id),
    `${question.id}|${version}`,
  );
  const details = useAsync(async () => {
    const { data, error } = await platformClient()
      .from("question_details")
      .select("high_yield,option_rationales")
      .eq("question_id", question.id)
      .maybeSingle();
    if (error) throw error;
    return data as { high_yield: string; option_rationales: string[] } | null;
  }, question.id);
  useEffect(() => {
    if (details.data) {
      setHighYield(details.data.high_yield);
      setRationales(
        question.choices.map(
          (_, i) => details.data?.option_rationales[i] ?? "",
        ),
      );
    }
  }, [details.data, question.choices]);
  useEffect(() => {
    setVerified(false);
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const refreshed = () => {
    images.reload();
    setVersion((v) => v + 1);
  };
  return (
    <Modal
      title="صور السؤال والشرح العلمي"
      onClose={() => !act.busy && onClose()}
      wide
    >
      <div className="space-y-6">
        <p dir="auto" className="text-sm leading-relaxed">
          {question.body}
        </p>
        <Notice tone="warning">
          افحص الصورة يدوياً وقارنها بالمصدر. اعتماد الصورة هنا لا يلغي تحذير
          السؤال في مراجعة الاستيراد الذكي.
        </Notice>
        {act.error && <Notice tone="error">{act.error}</Notice>}
        {(images.error || details.error) && (
          <Notice tone="error">
            تعذّر تحميل المرفقات أو الشرح.{" "}
            <ActionButton
              onClick={() => {
                images.reload();
                details.reload();
              }}
            >
              إعادة المحاولة
            </ActionButton>
          </Notice>
        )}
        {saved && <Notice tone="success">تم الحفظ.</Notice>}
        <QuestionImages key={`q${version}`} questionId={question.id} />
        <QuestionImages
          key={`e${version}`}
          questionId={question.id}
          kind="explanation"
        />
        {images.data?.map((m) => (
          <div
            key={m.id}
            className="flex items-center justify-between gap-3 rounded-xl border border-border p-3"
          >
            <p className="text-sm">
              {m.alt} · {m.kind === "question" ? "سؤال" : "شرح"}
            </p>
            <ActionButton
              size="sm"
              variant="danger"
              disabled={act.busy}
              onClick={() => setRemove(m.id)}
            >
              إزالة
            </ActionButton>
          </div>
        ))}
        <section className="space-y-4 rounded-xl border border-border p-4">
          <h3 className="text-sm font-semibold">إرفاق صورة أو استبدالها</h3>
          <p className="text-xs text-muted">
            PNG، JPEG، WebP · حتى ٨ ميغابايت. تجنّب أي بيانات تعريفية للمرضى.
          </p>
          <input
            aria-label="ملف الصورة"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
          />
          {preview && (
            <img
              src={preview}
              alt="معاينة الصورة قبل الاعتماد"
              className="max-h-72 w-full rounded-xl object-contain"
            />
          )}
          <label className="block space-y-2 text-sm">
            <span>موضع الصورة</span>
            <select
              className={inputCls}
              value={kind}
              onChange={(e) => setKind(e.target.value as typeof kind)}
            >
              <option value="question">السؤال</option>
              <option value="explanation">الشرح (محمية أثناء الامتحان)</option>
            </select>
          </label>
          <label className="block space-y-2 text-sm">
            <span>التخصص</span>
            <select
              className={inputCls}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {IMAGE_CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="block space-y-2 text-sm">
            <span>
              وصف الصورة لإمكانية الوصول (لا تذكر الإجابة في وصف صورة السؤال)
            </span>
            <input
              className={inputCls}
              maxLength={500}
              value={alt}
              onChange={(e) => setAlt(e.target.value)}
            />
          </label>
          <label className="block space-y-2 text-sm">
            <span>إضافة / استبدال</span>
            <select
              className={inputCls}
              value={replace}
              onChange={(e) => setReplace(e.target.value)}
            >
              <option value="">إضافة صورة جديدة</option>
              {images.data?.map((m) => (
                <option key={m.id} value={m.id}>
                  استبدال: {m.alt}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-start gap-3 text-sm leading-relaxed">
            <input
              className="mt-1"
              type="checkbox"
              checked={verified}
              onChange={(e) => setVerified(e.target.checked)}
            />
            تحقّقت يدوياً من دقة الصورة، ومن مطابقتها للسؤال وعدم احتوائها على
            بيانات شخصية.
          </label>
          <ActionButton
            disabled={act.busy || !file || !verified || !alt.trim()}
            variant="primary"
            onClick={async () => {
              if (!file) return;
              const ok = await act.run(async () => {
                await uploadImage(
                  question.id,
                  file,
                  kind,
                  alt,
                  category,
                  replace || undefined,
                );
                return true;
              });
              if (ok) {
                setFile(null);
                setAlt("");
                setReplace("");
                setSaved(true);
                refreshed();
              }
            }}
          >
            حفظ الصورة المعتمدة
          </ActionButton>
        </section>
        {pdfPath && (
          <Suspense fallback={<LoadingBlock />}>
            <PdfCropper pdfPath={pdfPath} onCrop={setFile} />
          </Suspense>
        )}
        <form
          className="space-y-4 border-t border-border pt-6"
          onSubmit={async (e) => {
            e.preventDefault();
            setSaved(false);
            const ok = await act.run(async () => {
              const { error } = await platformClient()
                .from("question_details")
                .upsert({
                  question_id: question.id,
                  option_rationales: rationales,
                  high_yield: highYield,
                  updated_at: new Date().toISOString(),
                });
              if (error) throw error;
              return true;
            });
            if (ok) setSaved(true);
          }}
        >
          <h3 className="font-semibold">شرح أكاديمي إضافي</h3>
          <p className="text-xs text-muted">
            تُحفظ هذه الأقسام إلى جانب الشرح الأصلي دون الكتابة فوقه. اكتب
            بالعربية مع المصطلحات الطبية الإنجليزية.
          </p>
          {question.choices.map((choice, i) => (
            <label key={i} className="block space-y-2 text-sm">
              <span dir="auto" className="block">
                {String.fromCharCode(65 + i)}. {choice}
              </span>
              <textarea
                className={inputCls}
                maxLength={1000}
                value={rationales[i] ?? ""}
                onChange={(e) =>
                  setRationales((r) =>
                    r.map((v, j) => (i === j ? e.target.value : v)),
                  )
                }
              />
            </label>
          ))}
          <label className="block space-y-2 text-sm">
            <span dir="ltr">High-Yield Exam Points</span>
            <textarea
              className={inputCls}
              maxLength={3000}
              value={highYield}
              onChange={(e) => setHighYield(e.target.value)}
            />
          </label>
          <ActionButton
            type="submit"
            disabled={act.busy || details.loading || Boolean(details.error)}
          >
            حفظ الشرح الإضافي
          </ActionButton>
        </form>
        {remove && (
          <ConfirmDialog
            title="إزالة الصورة؟"
            message="ستُفصل الصورة عن السؤال، ثم يُحذف ملفها. لا يتغير نص السؤال أو الشرح."
            danger
            confirmLabel="إزالة"
            busy={act.busy}
            onCancel={() => setRemove("")}
            onConfirm={async () => {
              const ok = await act.run(async () => {
                await removeImage(remove);
                return true;
              });
              if (ok) {
                setRemove("");
                refreshed();
              }
            }}
          />
        )}
      </div>
    </Modal>
  );
}
