import { useState } from "react";
import Modal from "../Modal";
import { ActionButton, Notice, inputCls } from "../admin/ui";
import { useAuth } from "../../lib/auth";
import { markDifficult, platformClient } from "../../lib/platform";
import { useAsync } from "../../lib/useAsync";
import { useAction } from "../../lib/useAction";
export default function QuestionTools({ questionId }: { questionId: string }) {
  const { user } = useAuth();
  const act = useAction();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const difficult = useAsync(async () => {
    if (!user) return false;
    const { data, error } = await platformClient()
      .from("question_reviews")
      .select("difficult")
      .eq("question_id", questionId)
      .maybeSingle();
    if (error) throw error;
    return Boolean(data?.difficult);
  }, `${questionId}|${user?.id}`);
  if (!user) return null;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <ActionButton
          size="sm"
          disabled={act.busy || difficult.loading || Boolean(difficult.error)}
          aria-pressed={difficult.data ?? false}
          onClick={async () => {
            await act.run(async () => {
              await markDifficult(questionId, !difficult.data);
              difficult.reload();
              return true;
            });
          }}
        >
          {difficult.data ? "◆ سؤال صعب" : "تمييز كصعب"}
        </ActionButton>
        <ActionButton
          size="sm"
          onClick={() => {
            setOpen(true);
            setSent(false);
          }}
        >
          الإبلاغ عن خطأ
        </ActionButton>
      </div>
      {(act.error || difficult.error) && (
        <Notice tone="error">{act.error ?? "تعذّر تحميل حالة المراجعة."}</Notice>
      )}
      {open && (
        <Modal
          title="الإبلاغ عن خطأ في السؤال"
          onClose={() => !act.busy && setOpen(false)}
        >
          {sent ? (
            <Notice tone="success">تم إرسال البلاغ للمراجعة.</Notice>
          ) : (
            <form
              className="space-y-4"
              onSubmit={async (e) => {
                e.preventDefault();
                const result = await act.run(async () => {
                  const { error } = await platformClient()
                    .from("question_reports")
                    .insert({
                      question_id: questionId,
                      user_id: user.id,
                      message,
                    });
                  if (error) throw error;
                  return true;
                });
                if (result) {
                  setSent(true);
                  setMessage("");
                }
              }}
            >
              <label className="block space-y-2 text-sm">
                <span>صف الخطأ دون إدخال بيانات شخصية</span>
                <textarea
                  className={inputCls}
                  required
                  minLength={5}
                  maxLength={2000}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                />
              </label>
              {act.error && <Notice tone="error">{act.error}</Notice>}
              <ActionButton type="submit" disabled={act.busy}>
                إرسال البلاغ
              </ActionButton>
            </form>
          )}
        </Modal>
      )}
    </div>
  );
}
