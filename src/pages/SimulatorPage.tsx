import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import ConfirmDialog from "../components/ConfirmDialog";
import { useAction } from "../lib/useAction";
import { rpc } from "../lib/platform";
import PageHeader from "../components/PageHeader";
import EmptyState from "../components/EmptyState";
import {
  ActionButton,
  LoadingBlock,
  Notice,
  inputCls,
} from "../components/admin/ui";
import { getExamCatalog, platformClient } from "../lib/platform";
import { useAuth } from "../lib/auth";
import { useAsync } from "../lib/useAsync";

export default function SimulatorPage() {
  const { user, ready } = useAuth();
  if (!ready) return <LoadingBlock />;
  return <SimulatorWorkspace key={user?.id ?? "guest"} />;
}

function SimulatorWorkspace() {
  const { user, ready } = useAuth();
  const [abandon, setAbandon] = useState(false);
  const action = useAction();
  const navigate = useNavigate();
  const catalog = useAsync(getExamCatalog, `${ready}|${user?.id}`);
  const open = useAsync(async () => {
    if (!user) return null;
    const { data, error } = await platformClient()
      .from("quiz_attempts")
      .select("id,bank_id,total")
      .eq("user_id", user.id)
      .eq("mode", "exam")
      .eq("status", "in_progress")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return data;
  }, `${ready}|${user?.id}`);
  const [subject, setSubject] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [count, setCount] = useState(50);
  const [minutes, setMinutes] = useState(60);
  const [timed, setTimed] = useState(true);
  const [random, setRandom] = useState(true);
  const banks = catalog.data ?? [];
  const subjects = [
    ...new Map(banks.map((b) => [b.subject_id, b.subject_title])).entries(),
  ];
  const lectures = [
    ...new Map(
      banks
        .filter((b) => !subject || b.subject_id === subject)
        .map((b) => [b.lesson_id, b.lesson_title]),
    ).entries(),
  ];
  const chosen = banks.filter((b) => selected.has(b.lesson_id));
  const available = chosen.reduce((n, b) => n + b.count, 0);
  return (
    <>
      <PageHeader
        title="محاكي الامتحان"
        description="صمّم امتحانك من المواد والمحاضرات المنشورة. التصحيح يظهر بعد التسليم، وتُحفظ جلسات حسابك تلقائياً."
      />
      {(catalog.loading || open.loading || !ready) && <LoadingBlock />}
      {(catalog.error || open.error) && (
        <Notice tone="error">
          تعذّر تحميل إعدادات الامتحان.{" "}
          <ActionButton
            onClick={() => {
              catalog.reload();
              open.reload();
            }}
          >
            إعادة المحاولة
          </ActionButton>
        </Notice>
      )}
      {open.data && (
        <section className="glass-panel mb-6 flex flex-wrap items-center justify-between gap-4 rounded-3xl p-6">
          <p>لديك امتحان محفوظ · {open.data.total} سؤالاً</p>
          <Link
            className="p-3 text-accent"
            to={`/banks/${open.data.bank_id}/exam`}
          >
            استئناف الامتحان
          </Link>
          <ActionButton variant="ghost" onClick={() => setAbandon(true)}>
            ترك الجلسة المحفوظة
          </ActionButton>
        </section>
      )}
      {!catalog.loading && !banks.length && !catalog.error && (
        <EmptyState
          title="لا توجد بنوك منشورة بعد"
          description="ستظهر خيارات الامتحان عند نشر محتوى المواد والمحاضرات."
        />
      )}
      {action.error && <Notice tone="error">{action.error}</Notice>}
      {abandon && open.data && (
        <ConfirmDialog
          title="ترك الامتحان المحفوظ؟"
          message="ستُغلق الجلسة دون تصحيح أو تغيير تقدم الدراسة. تُحفظ إجاباتها السابقة في سجل الجلسة، ولا يمكن استئنافها. يمكنك بعدها بدء امتحان جديد."
          confirmLabel="ترك الجلسة"
          busy={action.busy}
          onCancel={() => setAbandon(false)}
          onConfirm={async () => {
            if (!open.data) return;
            const storedAttemptId=open.data.id;
            const ok = await action.run(async () => {
              await rpc("abandon_exam", { p_attempt: storedAttemptId });
              return true;
            });
            if (ok) {
              setAbandon(false);
              open.reload();
            }
          }}
        />
      )}
      {banks.length > 0 && (
        <form
          className="glass-panel max-w-3xl space-y-6 rounded-3xl p-6 sm:p-8"
          noValidate={Boolean(open.data)}
          onSubmit={(e) => {
            e.preventDefault();
            if (open.loading || open.error || catalog.loading || catalog.error) return;
            if (open.data) {
              navigate(`/banks/${open.data.bank_id}/exam`);
              return;
            }
            if (!chosen.length || chosen.length > 100 || !available || !Number.isInteger(count) || count < 1 || count > 200 || (timed && (!Number.isInteger(minutes) || minutes < 1 || minutes > 240))) return;
            const query = new URLSearchParams({
              banks: chosen.map((b) => b.id).join(","),
              count: String(Math.min(count, available)),
              seconds: String(timed ? minutes * 60 : 0),
              random: String(random),
            });
            navigate(`/banks/${chosen[0].id}/exam?${query}`);
          }}
        >
          <label className="block space-y-2 text-sm">
            <span>المادة</span>
            <select
              className={inputCls}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            >
              <option value="">كل المواد</option>
              {subjects.map(([id, title]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="max-h-72 space-y-3 overflow-y-auto">
            <legend className="mb-3 text-sm font-semibold">
              المحاضرات · يمكن اختيار أكثر من مادة
            </legend>
            {lectures.map(([id, title]) => (
              <label
                key={id}
                className="flex min-h-11 items-center gap-3 rounded-xl border border-border px-4"
              >
                <input
                  type="checkbox"
                  checked={selected.has(id)}
                  onChange={(e) =>
                    setSelected((s) => {
                      const next = new Set(s);
                      if (e.target.checked) next.add(id);
                      else next.delete(id);
                      return next;
                    })
                  }
                />
<span className="text-sm">{title} <span className="text-xs text-muted">· {banks.find((bank) => bank.lesson_id === id)?.subject_title}</span></span>
              </label>
            ))}
          </fieldset>
          <p className="text-sm text-muted">
            {new Set(chosen.map((bank) => bank.lesson_id)).size} محاضرة مختارة · {available} سؤالاً متاحاً
          </p>
          <label className="block space-y-2 text-sm">
            <span>عدد الأسئلة (حتى ٢٠٠)</span>
            <input
              className={inputCls}
              type="number"
              min={1}
              max={200}
              required
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
            />
          </label>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={timed}
              onChange={(e) => setTimed(e.target.checked)}
            />
            امتحان بوقت محدد
          </label>
          {timed && (
            <label className="block space-y-2 text-sm">
              <span>المدة بالدقائق (حتى ٢٤٠)</span>
              <input
                className={inputCls}
                type="number"
                min={1}
                max={240}
                required
                value={minutes}
                onChange={(e) => setMinutes(Number(e.target.value))}
              />
            </label>
          )}
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={random}
              onChange={(e) => setRandom(e.target.checked)}
            />
            ترتيب عشوائي للأسئلة
          </label>
          {!user && (
            <p className="text-xs text-muted">
              وضع الضيف يُحفظ في هذا المتصفح فقط، ولا يدخل في إحصاءات الحساب.
            </p>
          )}
          {open.data && <p className="text-sm text-muted">توجد جلسة محفوظة؛ زر الاستئناف يفتحها بإعداداتها الأصلية. اتركها أولًا لتطبيق إعدادات امتحان جديد.</p>}
          <ActionButton
            type="submit"
            variant="primary"
            disabled={catalog.loading || open.loading || Boolean(catalog.error || open.error) || (!open.data && (!available || chosen.length > 100))}
          >
            {open.data ? "استئناف الجلسة المحفوظة" : "بدء الامتحان"}
          </ActionButton>
        </form>
      )}
    </>
  );
}
