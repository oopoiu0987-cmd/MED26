import { archiveQuestions } from "../../lib/platform";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import Breadcrumbs from "../../components/Breadcrumbs";
import ConfirmDialog from "../../components/ConfirmDialog";
import EmptyState from "../../components/EmptyState";
import PageHeader from "../../components/PageHeader";
import TitleModal from "../../components/admin/TitleModal";
import QuestionModal from "../../components/admin/QuestionModal";
import JsonImportModal from "../../components/admin/JsonImportModal";
import {
  ActionButton,
  LoadingBlock,
  Notice,
  StatusPill,
} from "../../components/admin/ui";
import NotFoundPage from "../NotFoundPage";
import {
  attachBankPdf,
  createQuestion,
  deleteQuestion,
  detachBankPdf,
  getAdminBank,
  listQuestions,
  moveItem,
  setBankPublished,
  updateBank,
  updateQuestion,
  type AdminQuestion,
} from "../../lib/admin";
import { getBankPdfUrl } from "../../lib/pdfStorage";
import { displayPdfName, PDF_BUCKET } from "../../lib/pdfRules";
import { getLesson, getSubject } from "../../lib/catalog";
import { useAction } from "../../lib/useAction";
import { useAsync } from "../../lib/useAsync";
import type { DraftQuestion } from "../../lib/questionImport";

const QuestionAssetsModal = lazy(
  () => import("../../components/admin/QuestionAssetsModal"),
);
const AiImportModal = lazy(
  () => import("../../components/admin/AiImportModal"),
);

interface ConfirmState {
  title: string;
  message: string;
  confirmLabel: string;
  danger: boolean;
  run: () => Promise<{ warning?: string }>;
}

const ORPHAN_WARNING =
  "تم الحذف، لكن تعذّر حذف الملف من التخزين. يمكن حذفه لاحقاً من لوحة التخزين.";

export default function BankEditor() {
  const { bankId = "" } = useParams();
  const bank = useAsync(() => getAdminBank(bankId), bankId);
  const questions = useAsync(() => listQuestions(bankId), bankId);
  const lesson = useAsync(
    () => (bank.data ? getLesson(bank.data.lessonId) : Promise.resolve(null)),
    bank.data?.lessonId ?? "",
  );
  const subject = useAsync(
    () =>
      lesson.data ? getSubject(lesson.data.subjectId) : Promise.resolve(null),
    lesson.data?.subjectId ?? "",
  );

  const act = useAction();
  const fileInput = useRef<HTMLInputElement>(null);
  const [assets, setAssets] = useState<AdminQuestion | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [editMeta, setEditMeta] = useState(false);
  const [questionEdit, setQuestionEdit] = useState<
    AdminQuestion | "new" | null
  >(null);
  const [importOpen, setImportOpen] = useState(false);
  const [aiImportOpen, setAiImportOpen] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  useEffect(() => {
    setAssets(null); setEditMeta(false); setQuestionEdit(null); setImportOpen(false); setAiImportOpen(false);
    setConfirm(null); setSearch(""); setShowArchived(false); setNotice(null); setWarning(null);
  }, [bankId]);

  if (!bank.loading && !bank.error && bank.data === null)
    return <NotFoundPage />;

  const b = bank.data;
  const allQuestions = questions.data ?? [];
  const qs = allQuestions.filter(
    (q) =>
      Boolean(q.archivedAt) === showArchived &&
      q.body.toLowerCase().includes(search.toLowerCase()),
  );
  const stems = new Map<string, number>();
  allQuestions
    .filter((q) => !q.archivedAt)
    .forEach((q) => {
      const key = q.body.trim().replace(/\s+/g, " ").toLowerCase();
      stems.set(key, (stems.get(key) ?? 0) + 1);
    });
  const reloadAll = () => {
    bank.reload();
    questions.reload();
  };

  const clearMessages = () => {
    setNotice(null);
    setWarning(null);
  };

  /** Runs a page-level write. Shows a success or warning message, then reloads the page data. */
  const perform = async (
    task: () => Promise<{ warning?: string; notice?: string }>,
  ) => {
    clearMessages();
    const result = await act.run(task);
    if (!result) return undefined;
    if (result.warning) setWarning(result.warning);
    if (result.notice) setNotice(result.notice);
    reloadAll();
    return result;
  };

  const togglePublish = () =>
    perform(async () => {
      if (!b) return {};
      await setBankPublished(bankId, !b.isPublished);
      return {
        notice: b.isPublished ? "تم إلغاء نشر البنك." : "تم نشر البنك.",
      };
    });

  const onPickPdf = (file: File | undefined) => {
    if (fileInput.current) fileInput.current.value = "";
    if (!file) return;
    perform(async () => {
      const r = await attachBankPdf(bankId, file);
      return {
        notice: "تم رفع ملف PDF.",
        warning: r.orphanedPdfs.length
          ? "تم رفع الملف الجديد، لكن تعذّر حذف الملف القديم من التخزين."
          : undefined,
      };
    });
  };

  const openPdf = async () => {
    if (!b?.pdfPath) return;
    const popup = window.open("", "_blank");
    if (popup) popup.opener = null;
    const ok = await act.run(async () => {
      const url = await getBankPdfUrl(b.pdfPath!, 300);
      if (!url) throw new Error("PDF unavailable");
      if (popup) popup.location.replace(url);
      else window.location.assign(url);
      return true;
    });
    if (!ok) popup?.close();
  };

  const askRemovePdf = () =>
    setConfirm({
      title: "حذف ملف PDF؟",
      message:
        "سيُفصل الملف عن هذا البنك ويُحذف من التخزين. الأسئلة النصية لن تتأثر.",
      confirmLabel: "حذف الملف",
      danger: true,
      run: async () => {
        const r = await detachBankPdf(bankId);
        return { warning: r.orphanedPdfs.length ? ORPHAN_WARNING : undefined };
      },
    });

  const askDeleteQuestion = (q: AdminQuestion, index: number) =>
    setConfirm({
      title: `حذف السؤال ${index + 1}؟`,
      message:
        "سيُنقل السؤال إلى الأرشيف ويُخفى عن الطلاب. التقدم والمحفوظات محفوظة، ويمكن استعادته من الأرشيف.",
      confirmLabel: "أرشفة",
      danger: true,
      run: async () => {
        await deleteQuestion(q.id);
        return {};
      },
    });

  const runConfirm = async () => {
    const task = confirm?.run;
    if (!task) return;
    await perform(async () => {
      const r = await task();
      return { warning: r.warning, notice: "تم تنفيذ الإجراء." };
    });
    // Close either way: a failure is shown on the page via act.error, not hidden behind the dialog.
    setConfirm(null);
  };

  const saveQuestion = async (draft: DraftQuestion) => {
    if (questionEdit && questionEdit !== "new")
      await updateQuestion(questionEdit.id, bankId, draft);
    else await createQuestion(bankId, draft);
    setNotice("تم حفظ السؤال.");
    questions.reload();
    bank.reload();
  };

  return (
    <>
      <Breadcrumbs
        items={[
          { label: "الإدارة", to: "/admin" },
          { label: "المواد", to: "/admin/subjects" },
          {
            label: subject.data?.title ?? "…",
            to: subject.data ? `/admin/subjects/${subject.data.id}` : undefined,
          },
          {
            label: lesson.data?.title ?? "…",
            to: lesson.data ? `/admin/lessons/${lesson.data.id}` : undefined,
          },
          { label: b?.title ?? "…" },
        ]}
      />

      {bank.loading && <LoadingBlock />}

      {bank.error && <Notice tone="error">تعذّر تحميل البنك.</Notice>}

      {b && (
        <div className="space-y-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <PageHeader
              title={b.title}
              description={b.description || "بنك أسئلة."}
            />
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill published={b.isPublished} />
              <ActionButton
                size="sm"
                variant="secondary"
                disabled={act.busy}
                onClick={() => setEditMeta(true)}
              >
                تعديل البيانات
              </ActionButton>
              <ActionButton
                size="sm"
                variant="primary"
                disabled={act.busy}
                onClick={togglePublish}
              >
                {b.isPublished ? "إلغاء النشر" : "نشر البنك"}
              </ActionButton>
            </div>
          </div>

          {act.error && <Notice tone="error">{act.error}</Notice>}
          {warning && <Notice tone="warning">{warning}</Notice>}
          {notice && <Notice tone="success">{notice}</Notice>}

          <section
            aria-labelledby="pdf-heading"
            className="rounded-3xl glass-panel p-6 shadow-sm"
          >
            <h2 id="pdf-heading" className="mb-4 text-lg font-semibold">
              ملف PDF
            </h2>
            <input
              ref={fileInput}
              type="file"
              accept="application/pdf"
              className="sr-only"
              aria-label="اختر ملف PDF"
              onChange={(e) => onPickPdf(e.target.files?.[0])}
            />
            {b.pdfPath ? (
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="min-w-0 break-all text-sm">
                  <span className="text-muted">الملف الحالي: </span>
                  {displayPdfName(b.pdfPath)}
                </p>
                <div className="flex flex-wrap gap-2">
                  <ActionButton
                    size="sm"
                    variant="secondary"
                    disabled={act.busy}
                    onClick={openPdf}
                  >
                    عرض الملف
                  </ActionButton>
                  <ActionButton
                    size="sm"
                    variant="secondary"
                    disabled={act.busy}
                    onClick={() => fileInput.current?.click()}
                  >
                    {act.busy ? "جارٍ الرفع…" : "استبدال"}
                  </ActionButton>
                  <ActionButton
                    size="sm"
                    variant="danger"
                    disabled={act.busy}
                    onClick={askRemovePdf}
                  >
                    حذف
                  </ActionButton>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-muted">
                  لا يوجد ملف. يُرفع الملف من جهازك مباشرة إلى تخزين خاص (حتى 20
                  ميغابايت).
                </p>
                <ActionButton
                  size="sm"
                  variant="primary"
                  disabled={act.busy}
                  onClick={() => fileInput.current?.click()}
                >
                  {act.busy ? "جارٍ الرفع…" : "رفع ملف PDF"}
                </ActionButton>
              </div>
            )}
            <p className="mt-4 text-xs text-muted">{`التخزين: ${PDF_BUCKET} (خاص)`}</p>
          </section>

          <section aria-labelledby="questions-heading" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="questions-heading" className="text-lg font-semibold">
                الأسئلة <span className="text-muted">({qs.length})</span>
              </h2>
              <div className="flex flex-wrap gap-2">
                <ActionButton
                  size="sm"
                  variant="primary"
                  className="border border-accent/40 bg-gradient-to-l from-accent to-[#a63049] text-white shadow-lg shadow-accent/20"
                  disabled={
                    act.busy || questions.loading || Boolean(questions.error)
                  }
                  onClick={() => setAiImportOpen(true)}
                >
                  <span aria-hidden="true">✦</span> الاستيراد الذكي بالذكاء
                  الاصطناعي
                </ActionButton>
                <ActionButton
                  size="sm"
                  variant="secondary"
                  disabled={act.busy}
                  onClick={() => setImportOpen(true)}
                >
                  استيراد JSON
                </ActionButton>
                <ActionButton
                  size="sm"
                  variant="primary"
                  disabled={act.busy}
                  onClick={() => setQuestionEdit("new")}
                >
                  إضافة سؤال
                </ActionButton>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex-1 text-sm">
                <span className="sr-only">بحث الأسئلة</span>
                <input
                  className="w-full rounded-xl border border-border bg-bg px-4 py-3"
                  placeholder="البحث في الأسئلة"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={showArchived}
                  onChange={(e) => setShowArchived(e.target.checked)}
                />
                الأرشيف
              </label>
            </div>
            <p className="text-xs text-muted">
              الاستيراد الذكي تجريبي ويتطلب مراجعة بشرية. لا يؤثر تعطل المزود
              على الدراسة أو استيراد JSON.
            </p>
            {questions.loading && <LoadingBlock />}
            {questions.error && (
              <Notice tone="error">تعذّر تحميل الأسئلة.</Notice>
            )}

            {!questions.loading && !questions.error && qs.length === 0 && (
              <EmptyState
                title="لا توجد أسئلة بعد"
                description="أضف سؤالاً يدوياً أو استورد ملف JSON."
              />
            )}

            {qs.length > 0 && (
              <ol className="space-y-3">
                {qs.map((q, index) => (
                  <li
                    key={q.id}
                    className="flex flex-col gap-4 rounded-3xl glass-panel p-5 shadow-sm sm:flex-row sm:items-start"
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent/10 text-sm font-semibold text-accent">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1 space-y-2">
                      <p
                        dir="auto"
                        className="whitespace-pre-line break-words font-medium leading-relaxed"
                      >
                        {q.body}
                      </p>
                      {(stems.get(
                        q.body.trim().replace(/\s+/g, " ").toLowerCase(),
                      ) ?? 0) > 1 && (
                        <p className="text-xs text-gold">
                          نص مكرر في هذا البنك — راجع المحتوى قبل النشر
                        </p>
                      )}
                      <p className="text-sm text-muted">
                        {q.choices.length} خيارات · الإجابة:{" "}
                        <span className="text-accent">
                          {q.choices[q.correctIndex]}
                        </span>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <ActionButton
                        size="sm"
                        variant="ghost"
                        aria-label={`تحريك السؤال ${index + 1} لأعلى`}
                        disabled={act.busy || index === 0 || Boolean(search.trim()) || showArchived}
                        onClick={() =>
                          perform(async () => {
                            await moveItem(
                              "questions",
                              "position",
                              allQuestions.map((x) => x.id),
                              index,
                              -1,
                              qs.map((x) => x.id),
                            );
                            return {};
                          })
                        }
                      >
                        ↑
                      </ActionButton>
                      <ActionButton
                        size="sm"
                        variant="ghost"
                        aria-label={`تحريك السؤال ${index + 1} لأسفل`}
                        disabled={act.busy || index === qs.length - 1 || Boolean(search.trim()) || showArchived}
                        onClick={() =>
                          perform(async () => {
                            await moveItem(
                              "questions",
                              "position",
                              allQuestions.map((x) => x.id),
                              index,
                              1,
                              qs.map((x) => x.id),
                            );
                            return {};
                          })
                        }
                      >
                        ↓
                      </ActionButton>
                      {q.archivedAt && (
                        <ActionButton
                          size="sm"
                          disabled={act.busy}
                          onClick={() =>
                            perform(async () => {
                              await archiveQuestions([q.id], false);
                              return { notice: "تمت استعادة السؤال." };
                            })
                          }
                        >
                          استعادة
                        </ActionButton>
                      )}
                      <ActionButton
                        size="sm"
                        variant="secondary"
                        disabled={act.busy || Boolean(q.archivedAt)}
                        onClick={() => setAssets(q)}
                      >
                        الصور والشرح
                      </ActionButton>
                      <ActionButton
                        size="sm"
                        variant="secondary"
                        disabled={act.busy || Boolean(q.archivedAt)}
                        onClick={() => setQuestionEdit(q)}
                      >
                        تعديل
                      </ActionButton>
                      <ActionButton
                        size="sm"
                        variant="danger"
                        disabled={act.busy}
                        onClick={() => askDeleteQuestion(q, index)}
                      >
                        أرشفة
                      </ActionButton>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      )}

      {assets && b && (
        <Suspense fallback={<LoadingBlock />}>
          <QuestionAssetsModal
            question={assets}
            pdfPath={b.pdfPath}
            onClose={() => setAssets(null)}
          />
        </Suspense>
      )}
      {editMeta && b && (
        <TitleModal
          heading="تعديل بيانات البنك"
          initial={{ title: b.title, description: b.description }}
          withDescription
          onClose={() => setEditMeta(false)}
          onSave={async (v) => {
            await updateBank(bankId, v);
            setNotice("تم حفظ البيانات.");
            bank.reload();
          }}
        />
      )}

      {questionEdit && (
        <QuestionModal
          initial={questionEdit === "new" ? undefined : questionEdit}
          onClose={() => setQuestionEdit(null)}
          onSave={saveQuestion}
        />
      )}

      {importOpen && (
        <JsonImportModal
          bankId={bankId}
          currentCount={allQuestions.length}
          onClose={() => setImportOpen(false)}
          onImported={(count) => {
            setImportOpen(false);
            setNotice(`تم استيراد ${count} سؤالاً.`);
            reloadAll();
          }}
        />
      )}

      {aiImportOpen && b && (
        <Suspense
          fallback={<LoadingBlock label="جارٍ تحميل الاستيراد الذكي…" />}
        >
          <AiImportModal
            bankId={bankId}
            pdfPath={b.pdfPath}
            published={b.isPublished}
            existing={allQuestions.filter((q) => !q.archivedAt)}
            onClose={() => setAiImportOpen(false)}
            onImported={(count) => {
              setAiImportOpen(false);
              setNotice(`تم استيراد ${count} سؤالاً معتمداً إلى المسودة.`);
              reloadAll();
            }}
          />
        </Suspense>
      )}

      {confirm && (
        <ConfirmDialog
          title={confirm.title}
          message={confirm.message}
          confirmLabel={confirm.confirmLabel}
          danger={confirm.danger}
          busy={act.busy}
          onConfirm={runConfirm}
          onCancel={() => setConfirm(null)}
        />
      )}
    </>
  );
}
