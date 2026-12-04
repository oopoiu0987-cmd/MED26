import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import PageHeader from "../../components/PageHeader";
import EmptyState from "../../components/EmptyState";
import Modal from "../../components/Modal";
import ConfirmDialog from "../../components/ConfirmDialog";
import {
  ActionButton,
  LoadingBlock,
  Notice,
  inputCls,
} from "../../components/admin/ui";
import {
  rpc,
  platformClient,
  listDecks,
  loadDeck,
  archiveQuestions,
  type Deck,
  type Flashcard,
} from "../../lib/platform";
import { useAuth } from "../../lib/auth";
import { useAction } from "../../lib/useAction";
import { useAsync } from "../../lib/useAsync";
import { activityLink, csvCell } from "../../lib/adminRules";

type Report = {
  questions?: { bank_id: string; body: string };
  id: string;
  question_id: string;
  message: string;
  status: string;
  resolution: string;
  created_at: string;
};
type Log = {
  id: number;
  actor_id: string | null;
  actor_name: string | null;
  actor_email: string | null;
  actor_role: "owner" | "admin" | "student" | string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  entity_label: string | null;
  severity: "low" | "medium" | "high" | string;
  details: Record<string, unknown> | null;
  created_at: string;
};

const activityActionLabel = (action: string) => {
  if (action === 'insert') return 'أضاف';
  if (action === 'update') return 'عدّل';
  if (action === 'delete') return 'حذف';
  if (action === 'publish') return 'نشر';
  if (action === 'unpublish') return 'ألغى نشر';
  if (action === 'archive') return 'أرشف';
  if (action === 'restore') return 'استعاد';
  if (action === 'view') return 'شاهد';
  if (action === 'role:admin') return 'منح صلاحية مشرف لـ';
  if (action === 'role:student') return 'سحب صلاحية المشرف من';
  if (action === 'import:replace') return 'استبدل أسئلة';
  if (action === 'import:append') return 'أضاف أسئلة إلى';
  if (action === 'start') return 'بدأ';
  if (action === 'answer') return 'أجاب عن';
  if (action === 'finish') return 'أنهى';
  if (action === 'bookmark_add') return 'حفظ في المفضلة';
  if (action === 'bookmark_remove') return 'أزال من المفضلة';
  return action;
};

const activityEntityLabel = (entity: string) => ({
  subjects: 'مادة',
  lessons: 'درس',
  question_banks: 'بنك أسئلة',
  questions: 'سؤال',
  question_reports: 'بلاغ',
  profiles: 'مستخدم',
  chat_channels: 'قناة شات',
  chat_channel_members: 'عضو شات',
  chat_messages: 'رسالة شات',
  flashcard_decks: 'مجموعة بطاقات',
  flashcards: 'بطاقة تعليمية',
  question_media: 'ملف سؤال',
  question_details: 'تفاصيل سؤال',
  quiz_attempts: 'اختبار',
}[entity] ?? entity);

const severityLabel = (severity: string) =>
  severity === "high" ? "حساس" : severity === "medium" ? "متوسط" : "اعتيادي";

const severityClass = (severity: string) =>
  severity === "high"
    ? "border-red-400/70 bg-red-500/10 text-red-200"
    : severity === "medium"
      ? "border-amber-400/70 bg-amber-500/10 text-amber-100"
      : "border-emerald-400/70 bg-emerald-500/10 text-emerald-100";
const actorRoleLabel = (role: string | null) =>
  role === "owner" ? "المالك" : role === "admin" ? "مشرف" : role === "student" ? "طالب" : "مستخدم";
function Reports() {
  const { user } = useAuth();
  const [filter, setFilter] = useState("open");
  const [edit, setEdit] = useState<Report | null>(null);
  const act = useAction();
  const data = useAsync(async () => {
    let query = platformClient()
      .from("question_reports")
      .select(
        "id,question_id,message,status,resolution,created_at,questions(bank_id,body)",
      )
      .order("created_at", { ascending: false })
      .limit(100);
    if (filter) query = query.eq("status", filter);
    const { data, error } = await query;
    if (error) throw error;
    // PostgREST returns a to-one relation here; normalize its generic SDK array inference too.
    const rows = data as unknown as (Omit<Report, "questions"> & {
      questions?: Report["questions"] | Report["questions"][];
    })[];
    return rows.map((row) => ({
      ...row,
      questions: Array.isArray(row.questions)
        ? row.questions[0]
        : row.questions,
    }));
  }, filter);
  return (
    <div className="space-y-5">
      <label className="block space-y-2 text-sm">
        <span>حالة البلاغ</span>
        <select
          className={inputCls}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          {[
            ["open", "مفتوح"],
            ["in_review", "قيد المراجعة"],
            ["resolved", "تم الحل"],
            ["dismissed", "مغلق"],
            ["", "كل الحالات"],
          ].map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
      </label>
      {data.loading && <LoadingBlock />}
      {data.error && <Notice tone="error">تعذّر تحميل البلاغات.</Notice>}
      {!data.loading && !data.data?.length && (
        <EmptyState
          title="لا توجد بلاغات"
          description="ستظهر بلاغات الطلاب في هذه القائمة."
        />
      )}
      {data.data?.map((r) => (
        <article key={r.id} className="glass-panel space-y-3 rounded-2xl p-5">
          <p dir="auto" className="whitespace-pre-line text-sm">
            {r.message}
          </p>
          <p className="text-xs text-muted">
            {new Date(r.created_at).toLocaleString("ar")} · {r.status}
          </p>
          {r.resolution && (
            <p dir="auto" className="text-sm">
              {r.resolution}
            </p>
          )}
          <p dir="ltr" className="break-all text-xs text-muted">
            Question: {r.question_id}
          </p>
          {r.questions?.bank_id && <Link className="inline-block text-sm text-accent" to={`/admin/banks/${r.questions.bank_id}`}>فتح البنك والسؤال</Link>}
          <ActionButton size="sm" onClick={() => {
            setEdit({ ...r, resolution: r.resolution ?? "" });
            void rpc('record_admin_activity', {
              p_action: 'view',
              p_entity: 'question_reports',
              p_entity_id: r.id,
              p_details: { status: r.status },
            }).catch(() => undefined);
          }}>
            مراجعة البلاغ
          </ActionButton>
        </article>
      ))}
      {edit && (
        <Modal title="معالجة البلاغ" onClose={() => !act.busy && setEdit(null)}>
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await act.run(async () => {
                const { data, error } = await platformClient()
                  .from("question_reports")
                  .update({
                    status: edit.status,
                    resolution: edit.resolution,
                    resolved_by: user?.id,
                  })
                  .eq("id", edit.id)
                  .select("id")
                  .single();
                if (error || !data)
                  throw error ?? new Error("report unavailable");
                return true;
              });
              if (ok) {
                setEdit(null);
                data.reload();
              }
            }}
          >
            <label className="block space-y-2 text-sm">
              <span>الحالة</span>
              <select
                className={inputCls}
                value={edit.status}
                onChange={(e) => setEdit({ ...edit, status: e.target.value })}
              >
                {["open", "in_review", "resolved", "dismissed"].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-2 text-sm">
              <span>ملاحظات الحل (يراها صاحب البلاغ)</span>
              <textarea
                className={inputCls}
                maxLength={2000}
                value={edit.resolution}
                onChange={(e) =>
                  setEdit({ ...edit, resolution: e.target.value })
                }
              />
            </label>
            {act.error && <Notice tone="error">{act.error}</Notice>}
            <ActionButton type="submit" disabled={act.busy}>
              حفظ
            </ActionButton>
          </form>
        </Modal>
      )}
    </div>
  );
}
function DeckManager() {
  const decks = useAsync(listDecks, "decks");
  const lessons = useAsync(async () => {
    const { data, error } = await platformClient()
      .from("lessons")
      .select("id,title,subjects(title)")
      .order("title")
      .limit(1000);
    if (error) throw error;
    return data;
  }, "lessons");
  const [selected, setSelected] = useState("");
  const [editDeck, setEditDeck] = useState<Partial<Deck> | null>(null);
  const [editCard, setEditCard] = useState<Partial<Flashcard> | null>(null);
  const [deletion, setDeletion] = useState<{
    table: "flashcards" | "flashcard_decks";
    id: string;
  } | null>(null);
  const act = useAction();
  const cards = useAsync(
    () => (selected ? loadDeck(selected, false) : Promise.resolve(null)),
    selected,
  );
  const reload = () => {
    decks.reload();
    cards.reload();
  };
  return (
    <div className="space-y-5">
      {(decks.error || lessons.error || cards.error || act.error) && (
        <Notice tone="error">
          {act.error ?? "تعذّر تحميل بيانات البطاقات."}
        </Notice>
      )}
      {(decks.loading || cards.loading) && <LoadingBlock />}
      <div className="flex flex-wrap gap-3">
        <ActionButton
          onClick={() =>
            setEditDeck({
              title: "",
              lesson_id: lessons.data?.[0]?.id ?? "",
              is_published: false,
            })
          }
        >
          إنشاء مجموعة
        </ActionButton>
        {selected && (
          <ActionButton
            onClick={() =>
              setEditCard({
                front: "",
                back: "",
                position: cards.data?.cards.length ?? 0,
              })
            }
          >
            إضافة بطاقة
          </ActionButton>
        )}
      </div>
      <label className="block space-y-2 text-sm">
        <span>المجموعة</span>
        <select
          className={inputCls}
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
        >
          <option value="">اختر مجموعة</option>
          {decks.data?.map((d) => (
            <option key={d.id} value={d.id}>
              {d.title} · {d.is_published ? "منشورة" : "مسودة"}
            </option>
          ))}
        </select>
      </label>
      {selected && (
        <div className="flex gap-3">
          <ActionButton
            onClick={() =>
              setEditDeck(decks.data?.find((d) => d.id === selected) ?? null)
            }
          >
            تعديل المجموعة والنشر
          </ActionButton>
          <ActionButton
            variant="danger"
            onClick={() =>
              setDeletion({ table: "flashcard_decks", id: selected })
            }
          >
            حذف المجموعة
          </ActionButton>
        </div>
      )}
      {cards.data?.cards.map((c) => (
        <article key={c.id} className="glass-panel space-y-3 rounded-2xl p-5">
          <p dir="auto" className="whitespace-pre-line">
            {c.front}
          </p>
          <p dir="auto" className="whitespace-pre-line text-sm text-muted">
            {c.back}
          </p>
          <div className="flex gap-3">
            <ActionButton size="sm" onClick={() => setEditCard(c)}>
              تعديل
            </ActionButton>
            <ActionButton
              size="sm"
              variant="danger"
              onClick={() => setDeletion({ table: "flashcards", id: c.id })}
            >
              حذف
            </ActionButton>
          </div>
        </article>
      ))}
      {editDeck && (
        <Modal
          title="بيانات مجموعة البطاقات"
          onClose={() => !act.busy && setEditDeck(null)}
        >
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await act.run(async () => {
                const patch = {
                  title: editDeck.title,
                  lesson_id: editDeck.lesson_id,
                  is_published: editDeck.is_published,
                };
                const query = editDeck.id
                  ? platformClient()
                      .from("flashcard_decks")
                      .update(patch)
                      .eq("id", editDeck.id)
                  : platformClient().from("flashcard_decks").insert(patch);
                const { data, error } = await query.select("id").single();
                if (error) throw error;
                setSelected(data.id);
                return true;
              });
              if (ok) {
                setEditDeck(null);
                reload();
              }
            }}
          >
            <label className="block space-y-2 text-sm">
              <span>العنوان</span>
              <input
                className={inputCls}
                required
                maxLength={200}
                value={editDeck.title ?? ""}
                onChange={(e) =>
                  setEditDeck({ ...editDeck, title: e.target.value })
                }
              />
            </label>
            <label className="block space-y-2 text-sm">
              <span>المحاضرة</span>
              <select
                required
                className={inputCls}
                value={editDeck.lesson_id ?? ""}
                onChange={(e) =>
                  setEditDeck({ ...editDeck, lesson_id: e.target.value })
                }
              >
                {lessons.data?.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={editDeck.is_published ?? false}
                onChange={(e) =>
                  setEditDeck({ ...editDeck, is_published: e.target.checked })
                }
              />
              نشر المجموعة (يخضع لنشر المادة والمحاضرة)
            </label>
            {act.error && <Notice tone="error">{act.error}</Notice>}
            <ActionButton type="submit" disabled={act.busy}>
              حفظ
            </ActionButton>
          </form>
        </Modal>
      )}
      {editCard && (
        <Modal
          title="البطاقة التعليمية"
          onClose={() => !act.busy && setEditCard(null)}
          wide
        >
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await act.run(async () => {
                const patch = {
                  deck_id: selected,
                  front: editCard.front,
                  back: editCard.back,
                  position: editCard.position,
                };
                const query = editCard.id
                  ? platformClient()
                      .from("flashcards")
                      .update(patch)
                      .eq("id", editCard.id)
                  : platformClient().from("flashcards").insert(patch);
                const { data, error } = await query.select("id").single();
                if (error || !data)
                  throw error ?? new Error("card unavailable");
                return true;
              });
              if (ok) {
                setEditCard(null);
                cards.reload();
              }
            }}
          >
            {(["front", "back"] as const).map((key, i) => (
              <label key={key} className="block space-y-2 text-sm">
                <span>
                  {i
                    ? "الشرح / الإجابة بالعربية والمصطلحات الإنجليزية"
                    : "السؤال / الوجه الأمامي"}
                </span>
                <textarea
                  className={`${inputCls} min-h-32`}
                  dir="auto"
                  required
                  maxLength={i ? 5000 : 3000}
                  value={editCard[key] ?? ""}
                  onChange={(e) =>
                    setEditCard({ ...editCard, [key]: e.target.value })
                  }
                />
              </label>
            ))}
            {act.error && <Notice tone="error">{act.error}</Notice>}
            <ActionButton type="submit" disabled={act.busy}>
              حفظ البطاقة
            </ActionButton>
          </form>
        </Modal>
      )}
      {deletion && (
        <ConfirmDialog
          title="حذف البطاقات؟"
          message="سيُحذف المحتوى المحدد وسجل مراجعته نهائياً. يمكن إلغاء نشر المجموعة بدلاً من حذفها."
          confirmLabel="حذف"
          danger
          busy={act.busy}
          onCancel={() => setDeletion(null)}
          onConfirm={async () => {
            const ok = await act.run(async () => {
              const { data, error } = await platformClient()
                .from(deletion.table)
                .delete()
                .eq("id", deletion.id)
                .select("id")
                .single();
              if (error || !data) throw error ?? new Error("unavailable");
              return true;
            });
            if (ok) {
              if (deletion.table === "flashcard_decks") setSelected("");
              setDeletion(null);
              reload();
            }
          }}
        />
      )}
    </div>
  );
}
function ContentSearch() {
  const [search, setSearch] = useState("");
  const [archived, setArchived] = useState(false);
  const act = useAction();
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState(false);
  const data = useAsync(async () => {
    // Search is sent as a parameter value; commas/parentheses are never interpolated into PostgREST grammar.
    let q = platformClient()
      .from("questions")
      .select("id,body,bank_id,archived_at")
      .order("updated_at", { ascending: false })
      .limit(100);
    q = archived ? q.not("archived_at", "is", null) : q.is("archived_at", null);
    if (search.trim())
      q = q.ilike("body", `%${search.trim().replace(/[%_\\]/g, "\\$&")}%`);
    const { data, error } = await q;
    if (error) throw error;
    return data;
  }, `${search}|${archived}`);
  return (
    <div className="space-y-5">
      <label className="block space-y-2 text-sm">
        <span>البحث في نص السؤال (أحدث ١٠٠ نتيجة)</span>
        <input
          className={inputCls}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setSelection(new Set());
          }}
        />
      </label>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          checked={archived}
          onChange={(e) => {
            setArchived(e.target.checked);
            setSelection(new Set());
          }}
        />
        سلة الأسئلة المؤرشفة
      </label>
      <ActionButton
        disabled={!selection.size || act.busy}
        onClick={() => setConfirm(true)}
      >
        {archived ? "استعادة المحدد" : "أرشفة المحدد"} ({selection.size})
      </ActionButton>
      {data.loading && <LoadingBlock />}
      {(data.error || act.error) && (
        <Notice tone="error">{act.error ?? "تعذّر تحميل المحتوى."}</Notice>
      )}
      {data.data?.map((q) => (
        <div
          key={q.id}
          className="glass-panel flex items-start gap-4 rounded-2xl p-5"
        >
          <input
            aria-label="تحديد السؤال"
            type="checkbox"
            checked={selection.has(q.id)}
            onChange={(e) =>
              setSelection((s) => {
                const next = new Set(s);
                if (e.target.checked) next.add(q.id);
                else next.delete(q.id);
                return next;
              })
            }
          />
          <div className="min-w-0 flex-1">
            <p dir="auto" className="whitespace-pre-line text-sm">
              {q.body}
            </p>
            <Link
              className="mt-2 inline-block text-sm text-accent"
              to={`/admin/banks/${q.bank_id}`}
            >
              فتح البنك
            </Link>
          </div>
        </div>
      ))}
      {confirm && (
        <ConfirmDialog
          title={archived ? "استعادة الأسئلة؟" : "أرشفة الأسئلة؟"}
          message={`سيتم تحديث ${selection.size} سؤالاً. الأرشفة تحفظ تقدم الطلاب وتمنع ظهور السؤال للطلاب. الأسئلة في امتحانات مفتوحة محمية من التعديل.`}
          confirmLabel="تأكيد"
          busy={act.busy}
          onCancel={() => setConfirm(false)}
          onConfirm={async () => {
            const ok = await act.run(async () => {
              await archiveQuestions([...selection], !archived);
              return true;
            });
            if (ok) {
              setSelection(new Set());
              setConfirm(false);
              data.reload();
            }
          }}
        />
      )}
    </div>
  );
}
export default function PlatformAdmin() {
  const { role } = useAuth();
  const canViewLog = role === "owner";
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab") ?? "reports";
  const tab = ["reports", "decks", "content", ...(canViewLog ? ["log"] : [])].includes(requestedTab) ? requestedTab : "reports";
  const setTab = (next: string) => setSearchParams({ tab: next });
  const [cursorHistory, setCursorHistory] = useState<number[]>([]);
  const beforeId = cursorHistory.length ? cursorHistory[cursorHistory.length - 1] : null;
  const [committedSearch, setCommittedSearch] = useState("");
  const [logSearch, setLogSearch] = useState("");
  const [logAction, setLogAction] = useState("all");
  const [logSeverity, setLogSeverity] = useState("all");
  const [logEntity, setLogEntity] = useState("all");
  const [selectedLog, setSelectedLog] = useState<Log | null>(null);
  const log = useAsync(async () => {
    if (tab !== "log" || !canViewLog) return [];
    return rpc<Log[]>("list_owner_activity", {
      p_limit: 100, p_before_id: beforeId, p_search: committedSearch || null,
      p_action: logAction === "all" ? null : logAction,
      p_entity: logEntity === "all" ? null : logEntity,
      p_severity: logSeverity === "all" ? null : logSeverity,
    });
  }, JSON.stringify([tab, canViewLog, beforeId, committedSearch, logAction, logEntity, logSeverity]));
  const filteredLogs = log.data ?? [];
  const logSummary = useMemo(() => ({
    total: filteredLogs.length,
    high: filteredLogs.filter((item) => item.severity === "high").length,
    changes: filteredLogs.filter((item) => ["update", "publish", "unpublish", "archive", "restore"].includes(item.action)).length,
    deletes: filteredLogs.filter((item) => item.action === "delete").length,
  }), [filteredLogs]);
  const exportLog = () => {
    const escape = csvCell;
    const rows = [
      ["الوقت", "الفاعل", "النوع", "العملية", "العنصر", "اسم العنصر", "الخطورة", "المعرّف"],
      ...filteredLogs.map((item) => [
        new Date(item.created_at).toLocaleString("ar"),
        item.actor_name || item.actor_email || "النظام",
        actorRoleLabel(item.actor_role),
        activityActionLabel(item.action),
        activityEntityLabel(item.entity),
        item.entity_label || "",
        severityLabel(item.severity),
        item.entity_id || "",
      ]),
    ];
    const blob = new Blob(["\ufeff" + rows.map((row) => row.map(escape).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `med26-admin-activity-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };
  const stats = useAsync(
    () => rpc<Record<string, number>>("staff_overview"),
    tab,
  );
  return (
    <>
      <PageHeader
        title="إدارة المنصة"
        description="متابعة المحتوى والبلاغات والمراجعة، بصلاحيات يفرضها الخادم."
      />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {Object.entries({
          subjects: "المواد",
          lessons: "المحاضرات",
          banks: "البنوك",
          published: "بنوك منشورة",
          questions: "الأسئلة",
          reports: "بلاغات مفتوحة",
        }).map(([key, label]) => (
          <div key={key} className="glass-panel rounded-2xl p-4">
            <p className="text-xs text-muted">{label}</p>
            <p className="mt-2 text-2xl font-semibold text-accent">
              {stats.data?.[key] ?? "—"}
            </p>
          </div>
        ))}
      </div>
      {stats.error && <Notice tone="error">تعذّر تحميل الإحصاءات.</Notice>}
      <nav className="mb-6 flex flex-wrap gap-2" aria-label="أدوات الإدارة">
        {[
          ["reports", "بلاغات الطلاب"],
          ["decks", "البطاقات التعليمية"],
          ["content", "البحث والاستعادة"],
          ...(canViewLog ? [["log", "سجل النشاط"]] : []),
        ].map(([key, label]) => (
          <ActionButton
            key={key}
            aria-pressed={tab === key}
            variant={tab === key ? "primary" : "secondary"}
            onClick={() => setTab(key)}
          >
            {label}
          </ActionButton>
        ))}
      </nav>
      {tab === "reports" && <Reports />}
      {tab === "decks" && <DeckManager />}
      {tab === "content" && <ContentSearch />}
      {tab === "log" && canViewLog && (
        <div className="space-y-4">
          {log.loading && <LoadingBlock />}
          {log.error && <Notice tone="error">تعذّر تحميل سجل النشاط.</Notice>}
          {!!filteredLogs.some((item) => item.severity === "high") && (
            <Notice tone="warning">
              توجد {filteredLogs.filter((item) => item.severity === "high").length} عملية حساسة ضمن النتائج الحالية. راجعها من زر التفاصيل.
            </Notice>
          )}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["نتائج الصفحة", logSummary.total],
              ["عمليات حساسة", logSummary.high],
              ["تعديلات ونشر", logSummary.changes],
              ["عمليات حذف", logSummary.deletes],
            ].map(([label, value]) => (
              <div key={String(label)} className="glass-panel rounded-2xl p-4">
                <p className="text-xs text-muted">{label}</p>
                <p className="mt-1 text-2xl font-semibold text-accent">{value}</p>
              </div>
            ))}
          </div>
          <div className="glass-panel grid gap-3 rounded-2xl p-4 sm:grid-cols-2 lg:grid-cols-4">
            <input className={inputCls} placeholder="ابحث باسم الطالب أو الإداري أو العنصر" value={logSearch} maxLength={200} onChange={(event) => setLogSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { setCommittedSearch(logSearch.trim()); setCursorHistory([]); } }} />
            <select className={inputCls} value={logAction} onChange={(event) => { setLogAction(event.target.value); setCursorHistory([]); }}>
              <option value="all">كل العمليات</option>
              {[...new Set(["insert", "update", "delete", "publish", "unpublish", "archive", "restore", "view", "role:admin", "role:student", "import:replace", "import:append", "start", "answer", "finish", "bookmark_add", "bookmark_remove", ...(log.data ?? []).map((item) => item.action)])].map((action) => <option key={action} value={action}>{activityActionLabel(action)}</option>)}
            </select>
            <select className={inputCls} value={logEntity} onChange={(event) => { setLogEntity(event.target.value); setCursorHistory([]); }}>
              <option value="all">كل العناصر</option>
              {[...new Set(["subjects", "lessons", "question_banks", "questions", "profiles", "question_reports", "chat_channels", "chat_channel_members", "chat_messages", "flashcard_decks", "flashcards", "question_media", "question_details", "quiz_attempts", ...(log.data ?? []).map((item) => item.entity)])].map((entity) => <option key={entity} value={entity}>{activityEntityLabel(entity)}</option>)}
            </select>
            <select className={inputCls} value={logSeverity} onChange={(event) => { setLogSeverity(event.target.value); setCursorHistory([]); }}>
              <option value="all">كل مستويات الخطورة</option>
              <option value="high">حساس</option>
              <option value="medium">متوسط</option>
              <option value="low">اعتيادي</option>
            </select>
            <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4">
              <ActionButton size="sm" onClick={() => { setCommittedSearch(logSearch.trim()); setCursorHistory([]); }}>بحث في كامل السجل</ActionButton>
              <ActionButton size="sm" onClick={exportLog} disabled={!filteredLogs.length || log.loading}>تصدير الصفحة CSV</ActionButton>
              <ActionButton size="sm" variant="secondary" disabled={log.loading} onClick={log.reload}>تحديث الصفحة</ActionButton>
              <ActionButton size="sm" variant="secondary" onClick={() => { setLogSearch(""); setCommittedSearch(""); setCursorHistory([]); setLogAction("all"); setLogEntity("all"); setLogSeverity("all"); }}>مسح الفلاتر</ActionButton>
            </div>
          </div>
          {!log.loading && !filteredLogs.length && <EmptyState title="لا توجد نتائج" description="غيّر البحث أو الفلاتر لعرض فعاليات أخرى." />}
          {filteredLogs.map((l) => (
            <article
              key={l.id}
              className={`glass-panel space-y-2 rounded-2xl border-s-4 p-4 text-sm ${l.severity === "high" ? "border-red-400/70" : l.severity === "medium" ? "border-amber-400/70" : "border-accent/50"}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="font-semibold">
                <span>{l.actor_name || l.actor_email || 'النظام'}</span>{' '}<span className="rounded-full bg-accent/10 px-2 py-0.5 text-xs text-accent">{actorRoleLabel(l.actor_role)}</span>{' '}
                <span className="text-accent">{activityActionLabel(l.action)}</span>{' '}
                <span>{activityEntityLabel(l.entity)}</span>{l.entity_label ? `: ${l.entity_label}` : ""}
                </p>
                <span className={`rounded-full border px-2 py-1 text-xs ${severityClass(l.severity)}`}>{severityLabel(l.severity)}</span>
              </div>
              <p className="text-xs text-muted">
                {l.entity_id ? `المعرّف: ${l.entity_id}` : 'عملية عامة'}
              </p>
              <p className="text-xs text-muted">
                {new Date(l.created_at).toLocaleString("ar")}
              </p>
              <div className="flex flex-wrap items-center gap-3"><ActionButton size="sm" variant="secondary" onClick={() => setSelectedLog(l)}>عرض التفاصيل</ActionButton>{activityLink(l) && <Link className="text-accent underline" to={activityLink(l)!}>فتح العنصر المرتبط</Link>}</div>
            </article>
          ))}
          <div className="flex flex-wrap gap-3">
            <ActionButton disabled={log.loading || !cursorHistory.length} onClick={() => setCursorHistory((current) => current.slice(0, -1))}>الصفحة الأحدث</ActionButton>
            <ActionButton disabled={log.loading || filteredLogs.length < 100} onClick={() => { const last = filteredLogs[filteredLogs.length - 1]; if (last) setCursorHistory((current) => [...current, last.id]); }}>الصفحة الأقدم</ActionButton>
          </div>
          <p className="text-xs text-muted">
            تُعرض ١٠٠ فعالية في الصفحة؛ التصفح والبحث يشملان كامل السجل المحفوظ. التصدير خاص بالصفحة الحالية. هذا المركز ومعلوماته وتصديره متاح للمالك فقط، ويشمل نشاط الطلاب والإداريين: بدء وحل الاختبارات، الإجابات، الإشارات المرجعية، والإضافات والتعديلات والحذف والنشر.
          </p>
          {selectedLog && (
            <Modal title="تفاصيل الفعالية" onClose={() => setSelectedLog(null)}>
              <div className="space-y-3 text-sm">
                <p><strong>الفاعل:</strong> {selectedLog.actor_name || selectedLog.actor_email || "النظام"} · {actorRoleLabel(selectedLog.actor_role)}</p>
                <p><strong>العملية:</strong> {activityActionLabel(selectedLog.action)}</p>
                <p><strong>العنصر:</strong> {activityEntityLabel(selectedLog.entity)}{selectedLog.entity_label ? ` · ${selectedLog.entity_label}` : ""}</p>
                <p><strong>الوقت:</strong> {new Date(selectedLog.created_at).toLocaleString("ar")}</p>
                <p dir="ltr" className="break-all text-xs text-muted"><strong>المعرّف:</strong> {selectedLog.entity_id || "—"}</p>
                {activityLink(selectedLog) && <Link className="inline-block text-accent underline" to={activityLink(selectedLog)!}>فتح العنصر المرتبط</Link>}
                {selectedLog.details && <pre dir="ltr" className="max-h-64 overflow-auto rounded-xl bg-black/20 p-3 text-xs">{JSON.stringify(selectedLog.details, null, 2)}</pre>}
              </div>
            </Modal>
          )}
        </div>
      )}
    </>
  );
}
