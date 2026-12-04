import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Breadcrumbs from '../../components/Breadcrumbs';
import MedicalExplanation from '../../components/quiz/MedicalExplanation';
import PageHeader from '../../components/PageHeader';
import { ActionButton, LoadingBlock, Notice } from '../../components/admin/ui';
import { useAuth } from '../../lib/auth';
import { explainQuestion } from '../../lib/aiExplain';
import { listPublicQuestionsByIds } from '../../lib/quiz';
import { useAction } from '../../lib/useAction';
import { useAsync } from '../../lib/useAsync';
import { answerLetter } from '../../lib/typography';

export default function AiQuestionPage() {
  const { questionId = '' } = useParams();
  const { user } = useAuth();
  const question = useAsync(() => listPublicQuestionsByIds([questionId]).then((items) => items[0] ?? null), questionId);
  const act = useAction();
  const [followup, setFollowup] = useState('');
  const identity = `${user?.id ?? ''}:${questionId}`;
  const currentIdentity = useRef(identity);
  currentIdentity.current = identity;
  const [answer, setAnswer] = useState('');
  useEffect(() => {
    setAnswer('');
    setFollowup('');
    act.setError(null);
  }, [identity, act.setError]);

  if (!user || user.is_anonymous) {
    return <><PageHeader title="شرح الإجابة" description="هذه الميزة متاحة بعد تسجيل الدخول." /><Notice tone="warning">سجّل الدخول أولاً حتى نعرض نتيجة السؤال المحفوظة بأمان.</Notice><Link className="mt-5 inline-flex rounded-full bg-accent px-5 py-3 text-sm font-semibold text-accent-fg" to="/entry">تسجيل الدخول</Link></>;
  }
  if (question.loading) return <LoadingBlock />;
  if (question.error || !question.data) return <Notice tone="error">تعذّر تحميل السؤال. ارجع إلى البنك وحاول مرة أخرى.</Notice>;
  const q = question.data;
  const ask = async () => {
    const result = await act.run(() => explainQuestion({ questionId, mode: 'why_choices', followup }));
    if (result && currentIdentity.current === identity) {
      setAnswer(result.answer);
      setFollowup('');
    }
  };
  return (
    <>
      <Breadcrumbs items={[{ label: 'الرئيسية', to: '/' }, { label: 'شرح الإجابة' }]} />
      <PageHeader title="شرح الإجابة" description="يعرض الموقع الإجابة المسجلة والشرح الموثوق من بنك الأسئلة، دون خدمة AI خارجية أو انتظار للحصة." />
      <div className="mx-auto max-w-4xl space-y-6">
        <section className="question-surface space-y-5">
          <div className="flex items-center justify-between gap-3 border-b border-border pb-4 text-xs text-muted"><span className="font-semibold text-accent">السؤال المختار</span><span>الشرح لا يغيّر إجابتك أو تقدمك</span></div>
          <p dir="auto" className="medical-copy whitespace-pre-line text-xl font-medium">{q.body}</p>
          <ol className="grid gap-3">{q.choices.map((choice, index) => <li key={index} className="medical-copy flex items-start gap-3 rounded-xl border border-border bg-bg/40 p-4"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-accent/30 bg-accent/10 text-xs font-semibold text-accent">{answerLetter(q.body, index)}</span><span>{choice}</span></li>)}</ol>
        </section>
        <section className="glass-panel space-y-4 rounded-3xl p-5 sm:p-6">
          <div><h2 className="text-lg font-semibold">لماذا هذه الإجابة؟</h2><p className="mt-1 text-sm text-muted">سيعرض الموقع الإجابة الصحيحة والشرح الذي سجله المشرف في بنك الأسئلة، مع مراجعة كل خيار.</p></div>
          <label className="block space-y-2 text-sm"><span>ملاحظة أو نقطة تريد تذكّرها (اختياري)</span><textarea className="w-full rounded-2xl border border-border bg-bg px-4 py-3" disabled={act.busy} maxLength={1200} rows={3} value={followup} onChange={(event) => setFollowup(event.target.value)} placeholder="مثال: ما الفكرة الأساسية التي يجب أن أتذكرها؟" /></label>
          {act.error && <Notice tone="error">{act.error}</Notice>}
          <ActionButton variant="primary" disabled={act.busy} onClick={ask}>{act.busy ? 'جارٍ تحميل الشرح…' : 'اعرض شرح الإجابة'}</ActionButton>
        </section>
        {answer && <section className="explanation-panel space-y-3 rounded-2xl p-5"><p className="text-xs font-semibold text-gold">شرح الإجابة المسجل</p><MedicalExplanation text={answer} className="text-base text-fg/90" /></section>}
      </div>
    </>
  );
}
