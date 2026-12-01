import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import PageHeader from '../components/PageHeader';
import { ActionButton, Notice, inputCls } from '../components/admin/ui';
import { useAuth } from '../lib/auth';
import { getDashboard } from '../lib/platform';
import { useAsync } from '../lib/useAsync';

type Tab = 'overview' | 'challenges' | 'tasks' | 'errors' | 'teams' | 'cases' | 'coach';
type Challenge = { id: string; title: string; target: number; done: number; status: 'open' | 'done'; createdAt: string };
type AcademyState = { challenges: Challenge[]; tasks: Record<string, boolean>; teams: string[]; contributions: string[]; cases: string[] };

const tabs: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'النظرة العامة' },
  { id: 'challenges', label: 'التحديات' },
  { id: 'tasks', label: 'مهامي' },
  { id: 'errors', label: 'بنك أخطائي' },
  { id: 'teams', label: 'الفرق' },
  { id: 'cases', label: 'حالات سريرية' },
  { id: 'coach', label: 'مساعد الدراسة' },
];

const defaultState: AcademyState = {
  challenges: [
    { id: 'starter', title: 'بداية MED26', target: 20, done: 0, status: 'open', createdAt: new Date().toISOString() },
  ],
  tasks: {}, teams: ['دفعة MED26'], contributions: [], cases: [],
};

function readState(key: string): AcademyState {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return { ...defaultState, ...JSON.parse(raw) };
  } catch { /* local storage can be unavailable in private browsing */ }
  return defaultState;
}

function Stat({ label, value, tone = 'text-accent' }: { label: string; value: string | number; tone?: string }) {
  return <div className="glass-panel rounded-3xl p-5"><p className="text-xs text-muted">{label}</p><p className={`mt-2 text-3xl font-semibold tabular-nums ${tone}`}>{value}</p></div>;
}

export default function AcademyPage() {
  const { user } = useAuth();
  const key = `med26-academy:${user?.id ?? 'guest'}`;
  const [state, setState] = useState<AcademyState>(() => readState(key));
  const [tab, setTab] = useState<Tab>('overview');
  const [challengeTitle, setChallengeTitle] = useState('');
  const [challengeTarget, setChallengeTarget] = useState('25');
  const [teamName, setTeamName] = useState('');
  const [contribution, setContribution] = useState('');
  const [coachQuestion, setCoachQuestion] = useState('');
  const [coachAnswer, setCoachAnswer] = useState('ابدأ بسؤالي عن خطتك أو أخطائك أو تنظيم وقتك.');
  const dashboard = useAsync(() => user ? getDashboard() : Promise.resolve(null), `${user?.id ?? 'guest'}-academy`);

  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(state)); } catch { /* keep the page usable offline */ }
  }, [key, state]);

  const errorTopics = useMemo(() => {
    const topics = dashboard.data?.topics ?? [];
    return topics.filter((topic) => topic.answered > 0).sort((a, b) => a.correct / a.answered - b.correct / b.answered).slice(0, 5);
  }, [dashboard.data]);
  const completedTasks = Object.values(state.tasks).filter(Boolean).length;
  const points = state.challenges.reduce((sum, challenge) => sum + challenge.done * 10, 0) + completedTasks * 25 + state.cases.length * 50;
  const level = Math.max(1, Math.floor(points / 250) + 1);
  const tasks = [
    ['questions', 'حل 20 سؤالًا من مادة تحتاج إلى تقوية', '/subjects'],
    ['review', 'راجع خمسة أخطاء سابقة', '/review'],
    ['focus', 'أكمل جلسة تركيز في غرف المذاكرة', '/focus'],
    ['case', 'افتح حالة سريرية جديدة', '#cases'],
  ] as const;
  const cases = [
    { id: 'chest-pain', title: 'ألم الصدر الحاد', detail: 'رتّب خطوات التقييم الأولي لمريض يصل إلى الطوارئ بألم صدري.' },
    { id: 'fever', title: 'حمى مستمرة', detail: 'ابنِ التشخيص التفريقي وحدد الفحوص الأولى بطريقة منظمة.' },
    { id: 'dyspnea', title: 'ضيق النفس', detail: 'وازن بين الأسباب القلبية والتنفسية قبل اختيار الفحص المناسب.' },
  ];
  const leaderboard = [
    { name: 'أنت', score: points, badge: 'مسارك' },
    { name: 'طالب المعرفة', score: 920, badge: 'محلل الحالات' },
    { name: 'رفيق التركيز', score: 760, badge: 'حارس السلسلة' },
    { name: 'المراجع الدقيق', score: 610, badge: 'بنك الأخطاء' },
  ].sort((a, b) => b.score - a.score);

  const createChallenge = () => {
    const title = challengeTitle.trim();
    const target = Math.max(1, Number(challengeTarget) || 25);
    if (!title) return;
    setState((current) => ({ ...current, challenges: [{ id: crypto.randomUUID(), title, target, done: 0, status: 'open', createdAt: new Date().toISOString() }, ...current.challenges] }));
    setChallengeTitle('');
  };
  const advanceChallenge = (id: string) => setState((current) => ({ ...current, challenges: current.challenges.map((item) => item.id === id ? { ...item, done: Math.min(item.target, item.done + 1), status: item.done + 1 >= item.target ? 'done' : 'open' } : item) }));
  const addTeam = () => { const name = teamName.trim(); if (!name || state.teams.includes(name)) return; setState((current) => ({ ...current, teams: [...current.teams, name] })); setTeamName(''); };
  const askCoach = () => {
    const q = coachQuestion.trim().toLowerCase();
    if (!q) return;
    const answer = q.includes('خطأ') || q.includes('ضعف') ? 'ابدأ بأقل موضوع دقة في بنك أخطائك، ثم حل مجموعة قصيرة من 10 أسئلة. لا تكرر الإجابة فقط؛ اكتب سبب الخطأ بكلمة واحدة: مفهوم، قراءة، أو تسرّع.' : q.includes('وقت') || q.includes('خطة') ? 'اقسم يومك إلى جلسة تركيز 25 دقيقة، ثم راحة قصيرة. اجعل أول جلسة لبنك أخطائك، والثانية لموضوع جديد، وسجّل النتيجة في مهامك اليومية.' : 'أنصحك اليوم بمهمة قصيرة قابلة للإنجاز: 20 سؤالًا، ثم مراجعة الأخطاء، ثم جلسة تركيز واحدة. الاستمرارية أهم من جلسة طويلة متقطعة.';
    setCoachAnswer(answer);
  };

  return <>
    <PageHeader title="MED26 Academy" description="حرمك الطبي الرقمي: تنافس، تعلّم، تعاون، وابنِ سجلًا يتطور معك لسنوات." />
    <div className="mb-6 flex gap-2 overflow-x-auto pb-2" role="tablist" aria-label="أقسام الأكاديمية">
      {tabs.map((item) => <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} onClick={() => setTab(item.id)} className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition ${tab === item.id ? 'bg-accent text-accent-fg' : 'border border-border text-muted hover:border-accent hover:text-accent'}`}>{item.label}</button>)}
    </div>

    {tab === 'overview' && <div className="space-y-6">
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Stat label="نقاطك" value={points} /><Stat label="المستوى" value={level} /><Stat label="مهام مكتملة" value={completedTasks} /><Stat label="حالات منجزة" value={state.cases.length} /></section>
      <div className="grid gap-6 lg:grid-cols-[1.1fr_.9fr]">
        <section className="glass-panel rounded-3xl p-6"><div className="flex items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">دوري MED26</h2><p className="mt-1 text-sm text-muted">ترتيب يتكافأ على التعلم والاستمرارية، لا على عدد النقرات فقط.</p></div><button type="button" className="text-sm text-accent hover:underline" onClick={() => setTab('challenges')}>كل التحديات</button></div><div className="mt-5 space-y-3">{leaderboard.map((row, index) => <div key={row.name} className="flex items-center gap-3 rounded-2xl bg-bg p-3"><span className="grid size-9 place-items-center rounded-full bg-accent/10 font-bold text-accent">{index + 1}</span><span className="flex-1"><b>{row.name}</b><small className="ms-2 text-muted">{row.badge}</small></span><strong>{row.score} نقطة</strong></div>)}</div></section>
        <section className="glass-panel rounded-3xl p-6"><h2 className="text-lg font-semibold">رحلتك الطبية</h2><p className="mt-2 text-sm text-muted">المستوى {level} · {level < 3 ? 'مستكشف العلوم الأساسية' : level < 6 ? 'متدرب سريري' : 'محلل حالات'}</p><div className="mt-6 space-y-4">{['علوم أساسية', 'تطبيق سريري', 'تحليل حالات', 'حارس MED26'].map((name, index) => <div key={name} className="flex items-center gap-3"><span className={`size-4 rounded-full ${index < Math.min(level, 4) ? 'bg-accent' : 'border-2 border-border'}`} /><span className={index < Math.min(level, 4) ? 'font-semibold' : 'text-muted'}>{name}</span></div>)}</div><Link to="/dashboard" className="mt-6 inline-block text-sm text-accent hover:underline">عرض الإحصاءات الكاملة</Link></section>
      </div>
      <section className="glass-panel rounded-3xl p-6"><div className="flex items-center justify-between"><h2 className="text-lg font-semibold">ماذا ستنجز اليوم؟</h2><button type="button" className="text-sm text-accent" onClick={() => setTab('tasks')}>فتح المهام</button></div><div className="mt-4 grid gap-3 sm:grid-cols-2">{tasks.slice(0, 3).map(([id, label, href]) => <Link key={id} to={href} className="rounded-2xl border border-border p-4 text-sm hover:border-accent"><span className="block font-semibold">{label}</span><span className="mt-2 block text-xs text-muted">مهمة قصيرة تبني سلسلة طويلة.</span></Link>)}</div></section>
    </div>}

    {tab === 'challenges' && <section className="space-y-6"><div className="glass-panel rounded-3xl p-6"><h2 className="text-lg font-semibold">أنشئ تحديًا</h2><p className="mt-1 text-sm text-muted">أنشئ هدفًا شخصيًا أو تحديًا مع فريقك. يمكن تطوير الدعوات والنتائج الجماعية لاحقًا دون تغيير هذا المسار.</p><div className="mt-4 grid gap-3 sm:grid-cols-[1fr_150px_auto]"><input className={inputCls} placeholder="مثال: 50 سؤالًا في القلب" value={challengeTitle} onChange={(event) => setChallengeTitle(event.target.value)} /><input className={inputCls} type="number" min="1" value={challengeTarget} onChange={(event) => setChallengeTarget(event.target.value)} aria-label="هدف التحدي" /><ActionButton variant="primary" onClick={createChallenge}>إنشاء التحدي</ActionButton></div></div><div className="grid gap-4 md:grid-cols-2">{state.challenges.map((challenge) => <article key={challenge.id} className="glass-panel rounded-3xl p-5"><div className="flex justify-between gap-3"><h3 className="font-semibold">{challenge.title}</h3><span className="text-xs text-muted">{challenge.status === 'done' ? 'مكتمل' : 'مفتوح'}</span></div><div className="mt-4 h-2 overflow-hidden rounded-full bg-border"><div className="h-full rounded-full bg-accent" style={{ width: `${(challenge.done / challenge.target) * 100}%` }} /></div><div className="mt-3 flex items-center justify-between text-sm"><span>{challenge.done} / {challenge.target}</span><button type="button" disabled={challenge.status === 'done'} className="text-accent disabled:text-muted" onClick={() => advanceChallenge(challenge.id)}>سجّل إنجازًا</button></div></article>)}</div></section>}

    {tab === 'tasks' && <section className="glass-panel rounded-3xl p-6"><h2 className="text-lg font-semibold">مهام اليوم</h2><p className="mt-1 text-sm text-muted">تتغير المهام حسب رحلتك، ويمكنك ربط كل مهمة بالأداة المناسبة.</p><div className="mt-5 space-y-3">{tasks.map(([id, label, href]) => <div key={id} className="flex items-center gap-3 rounded-2xl border border-border p-4"><input type="checkbox" checked={Boolean(state.tasks[id])} onChange={(event) => setState((current) => ({ ...current, tasks: { ...current.tasks, [id]: event.target.checked } }))} className="size-5 accent-accent" /><span className={`flex-1 text-sm ${state.tasks[id] ? 'text-muted line-through' : ''}`}>{label}</span><Link to={href} className="text-xs text-accent hover:underline">فتح</Link></div>)}</div></section>}

    {tab === 'errors' && <section className="space-y-5"><Notice tone="warning">هذا البنك يقرأ أضعف موضوعاتك من الإحصاءات الحالية، ثم يرسلّك إلى المراجعة الموجودة بدل إنشاء نظام اختبارات مكرر.</Notice>{errorTopics.length ? errorTopics.map((topic) => <article key={topic.lesson_id} className="glass-panel flex flex-wrap items-center gap-4 rounded-3xl p-5"><div className="flex-1"><h2 className="font-semibold">{topic.lesson_title}</h2><p className="mt-1 text-sm text-muted">{topic.correct} صحيحة من {topic.answered} · يحتاج مراجعة متباعدة</p></div><Link to="/review" className="rounded-full border border-border px-4 py-2 text-sm font-semibold hover:border-accent hover:text-accent">ابدأ المراجعة</Link></article>) : <div className="glass-panel rounded-3xl p-8 text-center text-muted">ابدأ حل الأسئلة حتى يبني MED26 بنك أخطائك من نتائجك الحقيقية.</div>}</section>}

    {tab === 'teams' && <section className="space-y-6"><div className="glass-panel rounded-3xl p-6"><h2 className="text-lg font-semibold">فرق الدراسة</h2><div className="mt-4 flex flex-wrap gap-3"><input className={`${inputCls} max-w-sm`} placeholder="اسم فريق جديد" value={teamName} onChange={(event) => setTeamName(event.target.value)} /><ActionButton variant="primary" onClick={addTeam}>إنشاء فريق</ActionButton></div></div><div className="grid gap-4 sm:grid-cols-2">{state.teams.map((team, index) => <article key={team} className="glass-panel rounded-3xl p-5"><div className="flex items-center gap-3"><span className="grid size-12 place-items-center rounded-2xl bg-accent/10 text-2xl">{['✦', '◆', '✚'][index % 3]}</span><div><h3 className="font-semibold">{team}</h3><p className="text-sm text-muted">فريق دراسي · {index + 1} إنجازات هذا الأسبوع</p></div></div><div className="mt-5 h-2 rounded-full bg-border"><div className="h-full w-2/3 rounded-full bg-accent" /></div><p className="mt-2 text-xs text-muted">الهدف الجماعي: 100 سؤال هذا الأسبوع</p></article>)}</div><div className="glass-panel rounded-3xl p-6"><h2 className="font-semibold">مساهمتك العلمية</h2><p className="mt-1 text-sm text-muted">اكتب ملاحظة أو شرحًا يستفيد منه زملاؤك. تُحفظ المسودة في ملفك.</p><textarea className={`${inputCls} mt-4`} rows={3} placeholder="شرح مختصر لمفهوم أو سؤال…" value={contribution} onChange={(event) => setContribution(event.target.value)} /><ActionButton className="mt-3" variant="primary" onClick={() => { if (contribution.trim()) { setState((current) => ({ ...current, contributions: [contribution.trim(), ...current.contributions] })); setContribution(''); } }}>حفظ المساهمة</ActionButton>{state.contributions.map((item, index) => <p key={`${item}-${index}`} className="mt-4 rounded-2xl bg-bg p-3 text-sm">{item}</p>)}</div></section>}

    {tab === 'cases' && <section className="grid gap-5 md:grid-cols-3">{cases.map((item) => { const done = state.cases.includes(item.id); return <article key={item.id} className="glass-panel rounded-3xl p-5"><span className="text-xs font-semibold text-accent">حالة سريرية</span><h2 className="mt-3 text-lg font-semibold">{item.title}</h2><p className="mt-2 text-sm leading-7 text-muted">{item.detail}</p><button type="button" className="mt-5 w-full rounded-full border border-border px-4 py-2 text-sm font-semibold hover:border-accent hover:text-accent" onClick={() => setState((current) => ({ ...current, cases: done ? current.cases.filter((id) => id !== item.id) : [...current.cases, item.id] }))}>{done ? 'تمت المراجعة' : 'ابدأ الحالة'}</button></article>; })}</section>}

    {tab === 'coach' && <section className="grid gap-6 lg:grid-cols-[1fr_.8fr]"><div className="glass-panel rounded-3xl p-6"><span className="text-xs font-semibold text-accent">مساعد MED26</span><h2 className="mt-3 text-2xl font-semibold">خطوتك التالية بوضوح</h2><p className="mt-3 text-sm leading-7 text-muted">مساعد دراسي داخل المنصة يعطيك توجيهًا فوريًا مبنيًا على عاداتك ومهامك، دون إرسال بياناتك إلى خدمة خارجية أو استهلاك رصيد توليد.</p><div className="mt-5 flex gap-2"><input className={inputCls} placeholder="بماذا أبدأ؟" value={coachQuestion} onChange={(event) => setCoachQuestion(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') askCoach(); }} /><ActionButton variant="primary" onClick={askCoach}>اسأل</ActionButton></div><div className="mt-5 rounded-2xl bg-accent/10 p-4 text-sm leading-7">{coachAnswer}</div></div><div className="glass-panel rounded-3xl p-6"><h2 className="font-semibold">اقتراح اليوم</h2><p className="mt-3 text-sm leading-7 text-muted">{errorTopics.length ? `ابدأ بمراجعة ${errorTopics[0].lesson_title} لأنها أقل موضوعاتك دقة حاليًا.` : 'حل أول مجموعة أسئلة حتى يستطيع المساعد تخصيص التوصيات.'}</p><Link to="/review" className="mt-5 inline-block text-sm text-accent hover:underline">فتح المراجعة الذكية</Link></div></section>}
  </>;
}
