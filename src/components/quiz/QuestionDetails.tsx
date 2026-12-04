import { useNearViewport } from "../../lib/useNearViewport";
import { platformClient } from "../../lib/platform";
import { useAsync } from "../../lib/useAsync";
import { useAuth } from "../../lib/auth";
import MedicalExplanation from "./MedicalExplanation";
import QuestionImages from "./QuestionImages";
import { ActionButton, Notice } from "../admin/ui";
export default function QuestionDetails({
  questionId,
}: {
  questionId: string;
}) {
  const { user } = useAuth();
  const { ref, visible } = useNearViewport();
  const data = useAsync(async () => {
    if (!visible) return null;
    const { data, error } = await platformClient()
      .from("question_details")
      .select("option_rationales,high_yield")
      .eq("question_id", questionId)
      .maybeSingle();
    if (error) throw error;
    return data as { option_rationales: string[]; high_yield: string } | null;
  }, `${questionId}|${user?.id}|${visible}`);
  return (
    <div ref={ref} className="min-h-px space-y-4">
      <QuestionImages questionId={questionId} kind="explanation" />
      {data.error && <Notice tone="warning">تعذّر تحميل تفاصيل الشرح. <ActionButton size="sm" onClick={data.reload}>إعادة المحاولة</ActionButton></Notice>}
      {data.data?.option_rationales.some(Boolean) && (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold">تفسير الخيارات</h3>
          {data.data.option_rationales.map(
            (r, i) =>
              r && (
                <div key={i} className="rounded-xl border border-border p-3">
                  <span dir="ltr" className="text-xs font-semibold text-accent">
                    {String.fromCharCode(65 + i)}
                  </span>
                  <MedicalExplanation text={r} />
                </div>
              ),
          )}
        </section>
      )}
      {data.data?.high_yield && (
        <section className="rounded-xl border border-accent/30 bg-accent/5 p-4">
          <h3 className="mb-2 text-sm font-semibold text-gold" dir="ltr">
            High-Yield Exam Point
          </h3>
          <MedicalExplanation text={data.data.high_yield} />
        </section>
      )}
    </div>
  );
}
