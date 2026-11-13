import { useState } from "react";
import { useAuth } from "../../lib/auth";
import { platformClient } from "../../lib/platform";
import { useAsync } from "../../lib/useAsync";
import { LoadingBlock, Notice, ActionButton } from "../admin/ui";
const statuses: Record<string, string> = {
  open: "مفتوح",
  in_review: "قيد المراجعة",
  resolved: "تم الحل",
  dismissed: "مغلق",
};
export default function MyReports() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const reports = useAsync(async () => {
    if (!open || !user) return [];
    const { data, error } = await platformClient()
      .from("question_reports")
      .select("id,message,status,resolution,created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw error;
    return data;
  }, `${open}|${user?.id}`);
  if (!user) return null;
  return (
    <details
      className="glass-panel my-6 rounded-2xl p-5"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="cursor-pointer text-sm font-semibold">
        بلاغاتي · الحالة ورد الإدارة
      </summary>
      {open && (
        <div className="mt-4 space-y-3">
          {reports.loading && <LoadingBlock />}
          {reports.error && (
            <Notice tone="error">
              تعذّر تحميل البلاغات.{" "}
              <ActionButton onClick={reports.reload}>
                إعادة المحاولة
              </ActionButton>
            </Notice>
          )}
          {reports.data?.map((r) => (
            <article
              key={r.id}
              className="space-y-2 rounded-xl border border-border p-4"
            >
              <p className="text-xs text-accent">
                {statuses[r.status] ?? r.status} ·{" "}
                {new Date(r.created_at).toLocaleDateString("ar")}
              </p>
              <p dir="auto" className="whitespace-pre-line text-sm">
                {r.message}
              </p>
              {r.resolution && (
                <p
                  dir="auto"
                  className="whitespace-pre-line text-sm text-muted"
                >
                  {r.resolution}
                </p>
              )}
            </article>
          ))}
          {!reports.loading && !reports.error && !reports.data?.length && (
            <p className="text-sm text-muted">
              لم ترسل بلاغات بعد. يظهر هنا أحدث ٥٠ بلاغاً لك.
            </p>
          )}
        </div>
      )}
    </details>
  );
}
