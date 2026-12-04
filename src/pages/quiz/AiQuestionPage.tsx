import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Breadcrumbs from '../../components/Breadcrumbs';
import MedicalExplanation from '../../components/quiz/MedicalExplanation';
import PageHeader from '../../components/PageHeader';
import { ActionButton, LoadingBlock, Notice } from '../../components/admin/ui';
import { useAuth } from '../../lib/auth';
import { explainQuestion, type AiExplainMode } from '../../lib/aiExplain';
import { listPublicQuestionsByIds } from '../../lib/quiz';
import { useAction } from '../../lib/useAction';
import { useAsync } from '../../lib/useAsync';
import { answerLetter } from '../../lib/typography';

const modes: Array<{ value: AiExplainMode; label: string; description: string }> = [
  { value: 'explain_correct', label: 'اشرح الإجابة الصحيحة', description: 'شرح علمي واضح مع ربط الفكرة بالمعلومة الأساسية.' },
  { value: 'why_choices', label: 'لماذا هذه الخيارات؟', description: 'قارن الخيارات ووضح سبب صحة أو خطأ كل خيار.' },
  { value: 'hint', label: 'أعطني تلميحاً', description: 'تلميح تدريجي يساعدك على التفكير دون كشف الإجابة مباشرة.' },
  { value: 'simplify', label: 'بسّطها لي', description: 'شرح مختصر وبسيط مناسب للمراجعة السريعة.' },
];

export default function AiQuestionPage() {
  const { questionId = '' } = useParams();
  const { user } = useAuth();
  const question = useAsync(() => listPublicQuestionsByIds([questionId]).then((items) => items[0] ?? null), questionId);
  const act = useAction();
  const [mode, setMode] = useState<AiExplainMode>('explain_correct');
  const [followup, setFollowup] = useState('');
  const identity = `${user?.id ?? ''}:${questionId}`;
  const currentIdentity = useRef(identity);
  currentIdentity.current = identity;
  const [answers, setAnswers] = useState<Array<{ identity: string; mode: AiExplainMode; prompt: string; answer: string }>>([]);
  useEffect(() => {
    setAnswers([]);
    setFollowup('');
    act.setError(null);
  }, [identity, act.setError]);

  if (!user || user.is_anonymous) {
    return <><PageHeader title="شرح السؤال بالذكاء الاصطناعي" description="هذه الميزة متاحة بعد تسجيل الدخول." /><Notice tone="warning">سجّل الدخول أولاً حتى نربط الشرح بحسابك ونحمي محتوى السؤال.</Notice><Link className="mt-5 inline-flex rounded-full bg-accent px-5 py-3 text-sm font-semibold text-accent-fg" to="/entry">تسجيل الدخول</Link></>;
  }
  if (question.loading) return <LoadingBlock />;
  if (question.error || !question.data) return <Notice tone="error">تعذّر تحميل السؤال. ارجع إلى البنك وحاول مرة أخرى.</Notice>;
  const q = question.data;
  const selectedMode = modes.find((item) => item.value === mode)!;
  const ask = async () => {
    const prompt = followup.trim() || selectedMode.label;
    const result = await act.run(() => explainQuestion({ questionId, mode, followup }));
    if (result && currentIdentity.current === identity) {
      setAnswers((items) => [...items, { identity, mode, prompt, answer: result.answer }]);
      setFollowup('');
    }
  };
  return (
    <>
      <Breadcrumbs items={[{ label: 'الرئيسية', to: '/' }, { label: 'شرح السؤال بالذكاء الاصطناعي' }]} />
      <PageHeader title="شرح السؤال بالذكاء الاصطناعي" description="اختر نوع المساعدة، وسيقرأ الذكاء الاصطناعي السؤال والخيارات تلقائياً." />
      <div className="mx-auto max-w-4xl space-y-6">
        <section className="question-surface space-y-5">
          <div className="flex items-center justify-between gap-3 border-b border-border pb-4 text-xs text-muted">
            <span className="font-semibold text-accent">السؤال المختار</span>
            <span>الشرح لا يغيّر إجابتك أو تقدمك</span>
          </div>
          <p dir="auto" className="medical-copy whitespace-pre-line text-xl font-medium">{q.body}</p>
          <ol className="grid gap-3">
            {q.choices.map((choice, index) => <li key={index} className="medical-copy flex items-start gap-3 rounded-xl border border-border bg-bg/40 p-4"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-accent/30 bg-accent/10 text-xs font-semibold text-accent">{answerLetter(q.body, index)}</span><span>{choice}</span></li>)}
          </ol>
        </section>
        <section className="glass-panel space-y-4 rounded-3xl p-5 sm:p-6">
          <div><h2 className="text-lg font-semibold">ماذا تريد من AI؟</h2><p className="mt-1 text-sm text-muted">سيتم استخدام السؤال والخيارات تلقائياً، ولا تحتاج إلى نسخها.</p></div>
          <div className="grid gap-3 sm:grid-cols-2">
            {modes.map((item) => <button key={item.value} type="button" disabled={act.busy} onClick={() => setMode(item.value)} className={`rounded-2xl border p-4 text-start transition ${mode === item.value ? 'border-accent bg-accent/10 text-accent' : 'border-border hover:border-accent/60'}`}><span className="font-semibold">{item.label}</span><span className="mt-1 block text-xs text-muted">{item.description}</span></button>)}
          </div>
          <label className="block space-y-2 text-sm"><span>سؤال إضافي اختياري</span><textarea className="w-full rounded-2xl border border-border bg-bg px-4 py-3" disabled={act.busy} maxLength={1200} rows={3} value={followup} onChange={(event) => setFollowup(event.target.value)} placeholder={`مثال: ${selectedMode.label} باللغة العربية مع المصطلحات الإنجليزية.`} /></label>
          {act.error && <Notice tone="error">{act.error}</Notice>}
          <ActionButton variant="primary" disabled={act.busy} onClick={ask}>{act.busy ? 'جارٍ تجهيز الشرح…' : 'ابدأ الشرح بالذكاء الاصطناعي'}</ActionButton>
        </section>
        {answers.filter(item => item.identity === identity).map((item, index) => <section key={`${index}-${item.mode}`} className="explanation-panel space-y-3 rounded-2xl p-5"><p className="text-xs font-semibold text-gold">{item.prompt}</p><MedicalExplanation text={item.answer} className="text-base text-fg/90" /></section>)}
      </div>
    </>
  );
}
