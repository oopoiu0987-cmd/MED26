import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Breadcrumbs from '../components/Breadcrumbs';
import PageHeader from '../components/PageHeader';
import EmptyState from '../components/EmptyState';
import { ActionButton, LoadingBlock, Notice, inputCls } from '../components/admin/ui';
import { useAuth } from '../lib/auth';
import { useAction } from '../lib/useAction';
import { useAsync } from '../lib/useAsync';
import { createFocusRoom, giveUpFocusSession, joinFocusRoom, listFocusMembers, listFocusRooms, listFocusSessions, listSessionMembers, startFocusSession, completeFocusSession, subscribeToFocusRoom, type FocusMember, type FocusRoom, type FocusSession, type FocusSessionMember } from '../lib/focusRooms';
import { getEarnedFocusAchievements, getFocusAchievements, getFocusAnalytics, type FocusAnalytics } from '../lib/focusStats';

const trees = { sprout: '🌱', pine: '🌲', oak: '🌳', cherry: '🌸', rose: '🌹', tulip: '🌷', sunflower: '🌻', lavender: '🪻', cactus: '🌵' } as const;
const treeNames = { sprout: 'شتلة', pine: 'صنوبر', oak: 'بلوط', cherry: 'كرز', rose: 'وردة', tulip: 'توليب', sunflower: 'دوار الشمس', lavender: 'لافندر', cactus: 'صبار' } as const;
const format = (seconds: number) => `${String(Math.floor(Math.max(0, seconds) / 60)).padStart(2, '0')}:${String(Math.max(0, seconds) % 60).padStart(2, '0')}`;

export default function FocusRoomsPage() {
  const { user, ready } = useAuth();
  const act = useAction();
  const roomsState = useAsync(() => user ? listFocusRooms() : Promise.resolve([]), `${ready}|${user?.id}`);
  const [period, setPeriod] = useState<'week' | 'month'>('week');
  const statsState = useAsync(() => user ? getFocusAnalytics(period) : Promise.resolve(null), `${ready}|${user?.id}|${period}`);
  const achievementsState = useAsync(() => user ? Promise.all([getFocusAchievements(), getEarnedFocusAchievements()]) : Promise.resolve([[], []] as [never[], never[]]), `${ready}|${user?.id}|achievements`);
  const [rooms, setRooms] = useState<FocusRoom[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [members, setMembers] = useState<FocusMember[]>([]);
  const [sessions, setSessions] = useState<FocusSession[]>([]);
  const [sessionMembers, setSessionMembers] = useState<FocusSessionMember[]>([]);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [duration, setDuration] = useState(25 * 60);
  const [tree, setTree] = useState<keyof typeof trees>('sprout');
  const [now, setNow] = useState(Date.now());
  const active = rooms.find((room) => room.id === activeId) ?? null;
  const running = sessions.find((session) => session.status === 'running' && new Date(session.ends_at).getTime() > now) ?? null;
  const remaining = running ? Math.ceil((new Date(running.ends_at).getTime() - now) / 1000) : 0;
  const progress = running ? Math.min(100, Math.max(0, (1 - remaining / running.duration_seconds) * 100)) : 0;
  const treeGrowth = running ? (progress >= 75 ? 3 : progress >= 45 ? 2 : progress >= 15 ? 1 : 0) : 0;
  const myMember = sessionMembers.find((member) => member.user_id === user?.id);
  const completedCount = sessions.filter((session) => session.status === 'completed').length;
  const witheredCount = sessions.filter((session) => session.status === 'withered').length;
  const stats = statsState.data as FocusAnalytics | null | undefined;
  const achievements = achievementsState.data?.[0] ?? [];
  const earned = new Set((achievementsState.data?.[1] ?? []).map((item) => item.achievement_code));

  useEffect(() => {
    const nextRooms = roomsState.data ?? [];
    setRooms(nextRooms);
    setActiveId((current) => current && nextRooms.some((room) => room.id === current) ? current : nextRooms[0]?.id ?? null);
  }, [roomsState.data]);
  useEffect(() => {
    if (!activeId) return;
    let alive = true;
    const reload = async () => {
      const [nextMembers, nextSessions] = await Promise.all([listFocusMembers(activeId), listFocusSessions(activeId)]);
      if (!alive) return;
      setMembers(nextMembers); setSessions(nextSessions);
      const current = nextSessions.find((session) => session.status === 'running' && new Date(session.ends_at).getTime() > Date.now());
      setSessionMembers(current ? await listSessionMembers(current.id) : []);
    };
    void reload().catch((error) => act.setError(error instanceof Error ? error.message : 'تعذّر تحميل الغرفة.'));
    const unsubscribe = subscribeToFocusRoom(activeId, () => { void reload(); });
    return () => { alive = false; unsubscribe(); };
  }, [activeId]);
  useEffect(() => { if (!running) return; const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, [running?.id]);
  useEffect(() => { if (running && remaining <= 0 && myMember?.status === 'focusing') void completeFocusSession(running.id).then(() => { setNow(Date.now()); statsState.reload(); achievementsState.reload(); }).catch(() => undefined); }, [remaining, running?.id, myMember?.status]);

  const refresh = async (selectedId?: string) => { const next = await listFocusRooms(); setRooms(next); setActiveId(selectedId ?? activeId ?? next[0]?.id ?? null); };
  const create = async () => { if (!name.trim()) return; const id = await act.run(() => createFocusRoom(name.trim())); if (id) { setName(''); await refresh(id); } };
  const join = async () => { if (!code.trim()) return; const id = await act.run(() => joinFocusRoom(code.trim())); if (id) { setCode(''); await refresh(id); } };
  const start = async () => { if (!active) return; const id = await act.run(() => startFocusSession(active.id, duration, tree)); if (id) { setNow(Date.now()); const next = await listFocusSessions(active.id); setSessions(next); setSessionMembers(await listSessionMembers(id)); } };
  const giveUp = async () => { if (!running) return; const ok = await act.run(async () => { await giveUpFocusSession(running.id); return true; }); if (ok) { setSessions(await listFocusSessions(running.room_id)); setSessionMembers(await listSessionMembers(running.id)); statsState.reload(); achievementsState.reload(); } };

  if (!ready) return <LoadingBlock />;
  if (!user) return <><PageHeader title="غرف المذاكرة" description="ازرع جلسة تركيز مشتركة مع زملائك في MED26." /><EmptyState title="سجّل الدخول للزراعة مع الآخرين" description="الغرف تحتاج حسابًا حتى تصل الدعوات والجلسات إلى أصحابها بشكل آمن." action={<Link className="inline-flex min-h-11 items-center rounded-full border border-border px-5 py-2 text-sm font-semibold hover:border-accent hover:text-accent" to="/entry">تسجيل الدخول</Link>} /></>;

  return <>
    <Breadcrumbs items={[{ label: 'مساحتي', to: '/dashboard' }, { label: 'غرف المذاكرة' }]} />
    <PageHeader title="غرف المذاكرة" description="ازرعوا معًا، ركّزوا معًا، وشاهدوا شجرتكم تكبر دون ضغط." />
    {act.error && <Notice tone="error">{act.error}</Notice>}
    {statsState.error && <Notice tone="error">تعذّر تحميل إحصاءات التركيز.</Notice>}
    <section className="mb-6 glass-panel rounded-3xl p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs text-muted">غابة إنجازاتك</p><h2 className="mt-1 text-xl font-semibold">مستوى {stats?.level ?? 1} · {stats?.tree_branch === 'ancient' ? 'الشجرة العتيقة' : stats?.tree_branch === 'forest' ? 'الغابة' : stats?.tree_branch === 'grove' ? 'البستان' : stats?.tree_branch === 'sapling' ? 'الشجرة الصغيرة' : 'البذرة'}</h2></div><div className="flex rounded-full bg-bg p-1"><button type="button" className={`rounded-full px-4 py-2 text-sm ${period === 'week' ? 'bg-accent text-accent-fg' : ''}`} onClick={() => setPeriod('week')}>هذا الأسبوع</button><button type="button" className={`rounded-full px-4 py-2 text-sm ${period === 'month' ? 'bg-accent text-accent-fg' : ''}`} onClick={() => setPeriod('month')}>هذا الشهر</button></div></div>
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">{[['وقت التركيز', `${Math.floor((stats?.total_focus_seconds ?? 0) / 3600)}س ${Math.floor(((stats?.total_focus_seconds ?? 0) % 3600) / 60)}د`], ['نسبة النجاح', `${stats?.success_rate ?? 0}%`], ['النقاط', stats?.points ?? 0], ['جلسات ناجحة', stats?.successful_sessions ?? 0]].map(([label, value]) => <div key={label} className="rounded-2xl bg-bg p-4"><p className="text-xs text-muted">{label}</p><p className="mt-2 text-2xl font-semibold text-accent" dir="ltr">{value}</p></div>)}</div>
      <div className="mt-5"><div className="mb-2 flex justify-between text-xs text-muted"><span>تطور الشجرة إلى المستوى التالي</span><span>{stats?.points ?? 0} نقطة</span></div><div className="h-2 overflow-hidden rounded-full bg-bg"><div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, ((stats?.points ?? 0) % 1000) / 10)}%` }} /></div></div>
      <div className="mt-6 flex flex-wrap gap-2">{achievements.map((achievement) => <span key={achievement.code} title={achievement.description} className={`rounded-full border px-3 py-2 text-xs ${earned.has(achievement.code) ? 'border-accent/30 bg-accent/10 text-accent' : 'border-border text-muted opacity-60'}`}>{achievement.icon} {achievement.title}</span>)}</div>
    </section>
    <div className="mb-6 flex flex-wrap gap-3"><Link to="/dashboard" className="rounded-full border border-border px-4 py-2 text-sm hover:border-accent">مساحتي</Link><span className="rounded-full bg-accent/10 px-4 py-2 text-sm text-accent">جلسات مكتملة: {completedCount}</span><span className="rounded-full bg-bg px-4 py-2 text-sm text-muted">أشجار ذابلة: {witheredCount}</span></div>
    <div className="grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
      <aside className="glass-panel rounded-3xl p-4">
        <div className="mb-4 flex items-center justify-between"><h2 className="font-semibold">غرفي</h2><span className="text-xs text-muted">{rooms.length}</span></div>
        <div className="mb-4 space-y-2"><input className={inputCls} placeholder="اسم غرفة جديدة" value={name} onChange={(e) => setName(e.target.value)} /><ActionButton variant="primary" size="sm" disabled={act.busy || !name.trim()} onClick={create}>إنشاء غرفة</ActionButton></div>
        <div className="mb-4 flex gap-2"><input className={`${inputCls} min-w-0 uppercase`} maxLength={6} placeholder="كود الدعوة" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} /><ActionButton size="sm" variant="secondary" disabled={act.busy || code.length !== 6} onClick={join}>انضمام</ActionButton></div>
        {rooms.length === 0 ? <p className="rounded-2xl bg-bg p-4 text-sm text-muted">أنشئ غرفة أو استخدم كود دعوة من زميل.</p> : <div className="space-y-2">{rooms.map((room) => <button key={room.id} type="button" onClick={() => setActiveId(room.id)} className={`w-full rounded-2xl p-3 text-start ${activeId === room.id ? 'bg-accent text-accent-fg' : 'bg-bg hover:text-accent'}`}><p className="truncate font-semibold">{room.name}</p><p className="mt-1 text-xs opacity-75">كود: <b dir="ltr">{room.invite_code}</b></p></button>)}</div>}
      </aside>
      <section className="glass-panel min-h-[600px] rounded-3xl p-5 sm:p-8">
        {!active ? <div className="grid min-h-[500px] place-items-center"><EmptyState title="ابدأ غرفة تركيز" description="الغرفة هي المساحة التي يزرع فيها أعضاء MED26 جلسة واحدة متزامنة." /></div> : <>
          <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5"><div><p className="text-xs text-muted">غرفة التركيز</p><h2 className="mt-1 text-2xl font-semibold">{active.name}</h2><p className="mt-2 text-sm text-muted">أرسل هذا الكود لزملائك: <strong className="rounded-lg bg-accent/10 px-2 py-1 font-mono tracking-widest text-accent" dir="ltr">{active.invite_code}</strong></p></div><div className="text-end text-sm text-muted">{members.length} أعضاء<div className="mt-2 flex flex-wrap justify-end gap-1">{members.slice(0, 5).map((member) => <span key={member.user_id} className="rounded-full bg-bg px-2 py-1 text-xs">{member.profile?.full_name || member.profile?.email || 'عضو'}</span>)}</div></div></header>
          <div className="mx-auto max-w-xl py-8 text-center">
            <div className={`mx-auto grid h-48 w-48 place-items-center rounded-full border-8 ${running ? 'border-accent/60 bg-accent/10 shadow-[0_0_60px_rgba(100,160,100,0.25)]' : 'border-border bg-bg'}`}><span className={`tree-growth-stage tree-growth-${treeGrowth} text-8xl ${running ? 'animate-pulse' : ''}`} aria-label={`نمو الشجرة ${treeGrowth + 1} من 4`}>{trees[running?.tree ?? tree]}</span></div>
            <p className="mt-5 text-sm text-muted">{running ? `الشجرة تنمو مع ${sessionMembers.length} مشاركين` : 'اختر شجرتك وابدأ جلسة مشتركة'}</p>
            {running ? <><p className="mt-3 text-6xl font-semibold tabular-nums text-accent" dir="ltr">{format(remaining)}</p><div className="mt-5 h-3 overflow-hidden rounded-full bg-bg"><div className="h-full rounded-full bg-accent transition-all" style={{ width: `${progress}%` }} /></div><div className="mt-5 flex flex-wrap justify-center gap-2">{sessionMembers.map((member) => <span key={member.user_id} className={`rounded-full px-3 py-1.5 text-xs ${member.status === 'gave_up' ? 'bg-red-100 text-red-700' : 'bg-bg text-muted'}`}>{member.profile?.full_name || member.profile?.email || 'عضو'} · {member.status === 'gave_up' ? 'استسلم' : 'يركّز'}</span>)}</div><ActionButton className="mt-6" variant="danger" disabled={act.busy || myMember?.status !== 'focusing'} onClick={giveUp}>إنهاء الجلسة وإذبال الشجرة</ActionButton></> : <>
              <div className="mt-6 flex flex-wrap justify-center gap-2">{[5, 15, 25, 50, 90, 120, 180, 300].map((minutes) => <button key={minutes} type="button" className={`glass-control rounded-full px-4 py-2 text-sm ${duration === minutes * 60 ? 'bg-accent text-accent-fg' : ''}`} onClick={() => setDuration(minutes * 60)}>{minutes >= 60 ? `${Math.floor(minutes / 60)}س` : `${minutes}د`}</button>)}<label className="glass-control flex items-center gap-2 rounded-full px-3 py-1.5 text-sm"><span>تخصيص (1–300 دقيقة)</span><input aria-label="مدة مخصصة بالدقائق" type="number" min={1} max={300} className="w-20 bg-transparent text-center outline-none" value={duration % 60 === 0 ? duration / 60 : ''} onChange={(event) => { const minutes = Number(event.target.value); if (Number.isFinite(minutes) && minutes >= 1 && minutes <= 300) setDuration(minutes * 60); }} /></label></div><div className="mt-3 flex flex-wrap justify-center gap-2">{(Object.keys(trees) as Array<keyof typeof trees>).map((key) => <button key={key} type="button" title={treeNames[key]} aria-label={treeNames[key]} className={`glass-control grid h-12 w-12 place-items-center rounded-2xl text-2xl ${tree === key ? 'bg-accent/15 ring-2 ring-accent' : ''}`} onClick={() => setTree(key)}>{trees[key]}</button>)}</div><ActionButton className="mt-6" variant="primary" disabled={act.busy} onClick={start}>ازرعوا معًا</ActionButton></>}
          </div>
        </>}
      </section>
    </div>
  </>;
}
