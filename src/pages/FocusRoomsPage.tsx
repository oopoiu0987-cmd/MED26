import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Breadcrumbs from '../components/Breadcrumbs';
import PageHeader from '../components/PageHeader';
import EmptyState from '../components/EmptyState';
import { ActionButton, LoadingBlock, Notice, inputCls } from '../components/admin/ui';
import { useAuth } from '../lib/auth';
import { useAction } from '../lib/useAction';
import { useAsync } from '../lib/useAsync';
import { describeError } from '../lib/errors';
import { focusLevelProgress, focusRemainingSeconds, parseFocusMinutes, runningFocusSession } from '../lib/focusRules';
import { createFocusRoom, giveUpFocusSession, joinFocusRoom, listFocusMembers, listFocusRooms, listFocusSessions, listSessionMembers, startFocusSession, completeFocusSession, subscribeToFocusRoom, type FocusMember, type FocusRoom, type FocusSession, type FocusSessionMember } from '../lib/focusRooms';
import { getEarnedFocusAchievements, getFocusAchievements, getFocusAnalytics } from '../lib/focusStats';

const trees = { sprout: '🌱', pine: '🌲', oak: '🌳', cherry: '🌸', rose: '🌹', tulip: '🌷', sunflower: '🌻', lavender: '🪻', cactus: '🌵' } as const;
const treeNames = { sprout: 'شتلة', pine: 'صنوبر', oak: 'بلوط', cherry: 'كرز', rose: 'وردة', tulip: 'توليب', sunflower: 'دوار الشمس', lavender: 'لافندر', cactus: 'صبار' } as const;
const format = (seconds: number) => `${String(Math.floor(Math.max(0, seconds) / 60)).padStart(2, '0')}:${String(Math.max(0, seconds) % 60).padStart(2, '0')}`;
const memberLabels = { focusing: 'يركّز', completed: 'اكتملت', gave_up: 'ذابلة' } as const;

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
  const [loadedScope, setLoadedScope] = useState('');
  const [roomLoading, setRoomLoading] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [settling, setSettling] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [durationDraft, setDurationDraft] = useState('25');
  const [tree, setTree] = useState<keyof typeof trees>('sprout');
  const [now, setNow] = useState(Date.now());
  const duration = parseFocusMinutes(durationDraft);
  const scope = `${user?.id ?? ''}|${activeId ?? ''}`;
  const currentSessions = loadedScope === scope ? sessions : [];
  const active = rooms.find((room) => room.id === activeId) ?? null;
  const running = runningFocusSession(currentSessions);
  const remaining = running ? focusRemainingSeconds(running.ends_at, now) : 0;
  const progress = running ? Math.min(100, Math.max(0, (1 - remaining / running.duration_seconds) * 100)) : 0;
  const treeGrowth = running ? (progress >= 75 ? 3 : progress >= 45 ? 2 : progress >= 15 ? 1 : 0) : 0;
  const myMember = sessionMembers.find((member) => member.user_id === user?.id);
  const completedCount = currentSessions.filter((session) => session.status === 'completed').length;
  const witheredCount = currentSessions.filter((session) => session.status === 'withered').length;
  const stats = statsState.data;
  const achievements = achievementsState.data?.[0] ?? [];
  const earned = new Set((achievementsState.data?.[1] ?? []).map((item) => item.achievement_code));
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const userRef = useRef(user?.id);
  userRef.current = user?.id;
  const reloadRoomRef = useRef<() => Promise<void>>(async () => undefined);
  const actionLock = useRef(false);
  const completionRef = useRef({ scope: '', id: '', pending: false, nextAttempt: 0 });
  const { reload: reloadStats } = statsState;
  const { reload: reloadAchievements } = achievementsState;

  useEffect(() => {
    const nextRooms = roomsState.data ?? [];
    setRooms(nextRooms);
    setActiveId((current) => current && nextRooms.some((room) => room.id === current) ? current : nextRooms.find((room) => room.running_session)?.id ?? nextRooms[0]?.id ?? null);
  }, [roomsState.data]);

  useEffect(() => {
    setMembers([]); setSessions([]); setSessionMembers([]); setRoomError(null); setSettling(false);
    if (!activeId || !user) { setRoomLoading(false); return; }
    let alive = true;
    let inFlight = false;
    let queued = false;
    let previousOutcomes: string | null = null;
    setRoomLoading(true);
    const reload = async () => {
      if (!alive) return;
      if (inFlight) { queued = true; return; }
      inFlight = true;
      try {
        do {
          queued = false;
          const [nextMembers, nextSessions] = await Promise.all([listFocusMembers(activeId), listFocusSessions(activeId)]);
          const current = runningFocusSession(nextSessions);
          const nextSessionMembers = current ? await listSessionMembers(current.id) : [];
          // Check after every request sequence, including the last await: old rooms must never overwrite a new room.
          if (!alive || scopeRef.current !== scope) return;
          setMembers(nextMembers); setSessions(nextSessions); setSessionMembers(nextSessionMembers);
          setLoadedScope(scope);
          setRooms((previous) => previous.map((room) => room.id === activeId ? { ...room, running_session: current ? { id: current.id, ends_at: current.ends_at } : null } : room));
          const outcomes = nextSessions.map((session) => `${session.id}:${session.status}`).join('|');
          if (previousOutcomes !== null && previousOutcomes !== outcomes) { reloadStats(); reloadAchievements(); }
          previousOutcomes = outcomes;
          setRoomError(null); setNow(Date.now());
        } while (queued && alive);
      } catch (error) {
        if (alive && scopeRef.current === scope) setRoomError(describeError(error));
      } finally {
        inFlight = false;
        if (alive && scopeRef.current === scope) setRoomLoading(false);
      }
    };
    reloadRoomRef.current = reload;
    void reload();
    const onChange = () => { void reload(); };
    const unsubscribe = subscribeToFocusRoom(activeId, onChange);
    // Free-tier fallback when Realtime is unavailable; no hidden-tab polling.
    const poll = window.setInterval(() => { if (document.visibilityState === 'visible') onChange(); }, 30000);
    const resume = () => { if (document.visibilityState === 'visible') onChange(); };
    window.addEventListener('focus', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      alive = false; unsubscribe(); window.clearInterval(poll);
      window.removeEventListener('focus', resume); document.removeEventListener('visibilitychange', resume);
      if (reloadRoomRef.current === reload) reloadRoomRef.current = async () => undefined;
    };
  }, [activeId, user?.id, reloadStats, reloadAchievements]);

  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [running?.id]);

  useEffect(() => {
    if (!running || remaining > 0 || roomLoading) return;
    if (completionRef.current.id !== running.id || completionRef.current.scope !== scope) {
      completionRef.current = { scope, id: running.id, pending: false, nextAttempt: 0 };
    }
    const attempt = completionRef.current;
    if (attempt.pending || now < attempt.nextAttempt) return;
    attempt.pending = true;
    attempt.nextAttempt = now + 5000;
    setSettling(true);
    void completeFocusSession(running.id).then(async () => {
      if (scopeRef.current !== scope) return;
      await reloadRoomRef.current(); reloadStats(); reloadAchievements();
    }).catch((error: unknown) => {
      if (scopeRef.current === scope) setRoomError(describeError(error));
    }).finally(() => {
      attempt.pending = false;
      if (scopeRef.current === scope) setSettling(false);
    });
  }, [now, remaining, running?.id, roomLoading, scope, reloadStats, reloadAchievements]);

  const runAction = async (task: () => Promise<void>) => {
    if (actionLock.current) return;
    actionLock.current = true;
    try { await act.run(task); } finally { actionLock.current = false; }
  };
  const refresh = async (selectedId: string, expectedUser: string) => {
    const next = await listFocusRooms();
    if (userRef.current !== expectedUser) return;
    setRooms(next);
    setActiveId((current) => next.some((room) => room.id === selectedId) ? selectedId : next.some((room) => room.id === current) ? current : next[0]?.id ?? null);
    // Joining the already selected room must also reload its participants.
    if (scopeRef.current === `${expectedUser}|${selectedId}`) await reloadRoomRef.current();
  };
  const create = () => runAction(async () => {
    if (!name.trim() || !user) return;
    const expectedUser = user.id;
    const id = await createFocusRoom(name);
    if (userRef.current !== expectedUser) return;
    setName(''); await refresh(id, expectedUser);
  });
  const join = () => runAction(async () => {
    if (!code.trim() || !user) return;
    const expectedUser = user.id;
    const id = await joinFocusRoom(code);
    if (userRef.current !== expectedUser) return;
    setCode(''); await refresh(id, expectedUser);
  });
  const start = () => runAction(async () => {
    if (!active || duration === null || roomLoading || loadedScope !== scope || roomError) return;
    const expectedScope = scope;
    await startFocusSession(active.id, duration, tree);
    if (scopeRef.current !== expectedScope) return;
    await reloadRoomRef.current(); reloadStats(); reloadAchievements();
  });
  const giveUp = () => runAction(async () => {
    if (!running || remaining <= 0) return;
    const expectedScope = scope;
    await giveUpFocusSession(running.id);
    if (scopeRef.current !== expectedScope) return;
    await reloadRoomRef.current(); reloadStats(); reloadAchievements();
  });

  if (!ready) return <LoadingBlock />;
  if (!user) return <><PageHeader title="غرف المذاكرة" description="ازرع جلسة تركيز مشتركة مع زملائك في MED26." /><EmptyState title="سجّل الدخول للزراعة مع الآخرين" description="الغرف تحتاج حسابًا حتى تصل الدعوات والجلسات إلى أصحابها بشكل آمن." action={<Link className="inline-flex min-h-11 items-center rounded-full border border-border px-5 py-2 text-sm font-semibold hover:border-accent hover:text-accent" to="/entry">تسجيل الدخول</Link>} /></>;

  return <>
    <Breadcrumbs items={[{ label: 'مساحتي', to: '/dashboard' }, { label: 'غرف المذاكرة' }]} />
    <PageHeader title="غرف المذاكرة" description="ازرعوا معًا، ركّزوا معًا، وشاهدوا شجرتكم تكبر دون ضغط." />
    {act.error && <Notice tone="error">{act.error}</Notice>}
    {roomsState.error && <Notice tone="error">{describeError(roomsState.error)} <button type="button" className="underline" onClick={roomsState.reload}>إعادة تحميل الغرف</button></Notice>}
    {statsState.error && <Notice tone="error">تعذّر تحميل إحصاءات التركيز.</Notice>}
    {achievementsState.error && <Notice tone="error">تعذّر تحميل إنجازات التركيز.</Notice>}
    <section className="mb-6 glass-panel rounded-3xl p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs text-muted">غابة إنجازاتك</p><h2 className="mt-1 text-xl font-semibold">مستوى {stats?.level ?? 1} · {stats?.tree_branch === 'ancient' ? 'الشجرة العتيقة' : stats?.tree_branch === 'forest' ? 'الغابة' : stats?.tree_branch === 'grove' ? 'البستان' : stats?.tree_branch === 'sapling' ? 'الشجرة الصغيرة' : 'البذرة'}</h2></div><div className="flex rounded-full bg-bg p-1"><button type="button" className={`rounded-full px-4 py-2 text-sm ${period === 'week' ? 'bg-accent text-accent-fg' : ''}`} onClick={() => setPeriod('week')}>هذا الأسبوع</button><button type="button" className={`rounded-full px-4 py-2 text-sm ${period === 'month' ? 'bg-accent text-accent-fg' : ''}`} onClick={() => setPeriod('month')}>هذا الشهر</button></div></div>
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">{[['وقت التركيز', `${Math.floor((stats?.total_focus_seconds ?? 0) / 3600)}س ${Math.floor(((stats?.total_focus_seconds ?? 0) % 3600) / 60)}د`], ['نسبة النجاح', `${stats?.success_rate ?? 0}%`], ['النقاط الكلية', stats?.points ?? 0], ['جلسات ناجحة', stats?.successful_sessions ?? 0]].map(([label, value]) => <div key={label} className="rounded-2xl bg-bg p-4"><p className="text-xs text-muted">{label}</p><p className="mt-2 text-2xl font-semibold text-accent" dir="ltr">{value}</p></div>)}</div>
      <div className="mt-5"><div className="mb-2 flex justify-between text-xs text-muted"><span>تطور الشجرة إلى المستوى التالي</span><span>{stats?.points ?? 0} نقطة</span></div><div className="h-2 overflow-hidden rounded-full bg-bg"><div className="h-full rounded-full bg-accent" style={{ width: `${focusLevelProgress(stats?.points ?? 0, stats?.level ?? 1)}%` }} /></div></div>
      <div className="mt-6 flex flex-wrap gap-2">{achievements.map((achievement) => <span key={achievement.code} title={achievement.description} className={`rounded-full border px-3 py-2 text-xs ${earned.has(achievement.code) ? 'border-accent/30 bg-accent/10 text-accent' : 'border-border text-muted opacity-60'}`}>{achievement.icon} {achievement.title}</span>)}</div>
    </section>
    <div className="mb-6 flex flex-wrap gap-3"><Link to="/dashboard" className="rounded-full border border-border px-4 py-2 text-sm hover:border-accent">مساحتي</Link><span className="rounded-full bg-accent/10 px-4 py-2 text-sm text-accent">مكتملة: {completedCount}</span><span className="rounded-full bg-bg px-4 py-2 text-sm text-muted">ذابلة: {witheredCount} · آخر 20 جلسة للغرفة</span></div>
    <div className="grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
      <aside className="glass-panel rounded-3xl p-4">
        <div className="mb-4 flex items-center justify-between"><h2 className="font-semibold">غرفي</h2><span className="text-xs text-muted">{rooms.length}</span></div>
        <div className="mb-4 space-y-2"><input aria-label="اسم غرفة جديدة" maxLength={80} className={inputCls} placeholder="اسم غرفة جديدة" value={name} onChange={(e) => setName(e.target.value)} /><ActionButton variant="primary" size="sm" disabled={act.busy || roomsState.loading || !name.trim()} onClick={create}>إنشاء غرفة</ActionButton></div>
        <div className="mb-4 flex gap-2"><input aria-label="كود الدعوة" className={`${inputCls} min-w-0 uppercase`} maxLength={6} placeholder="كود الدعوة" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} /><ActionButton size="sm" variant="secondary" disabled={act.busy || roomsState.loading || !/^[A-Z0-9]{6}$/.test(code.trim())} onClick={join}>انضمام</ActionButton></div>
        {roomsState.loading && rooms.length === 0 ? <LoadingBlock /> : rooms.length === 0 ? <p className="rounded-2xl bg-bg p-4 text-sm text-muted">أنشئ غرفة أو استخدم كود دعوة من زميل.</p> : <div className="space-y-2">{rooms.map((room) => <button key={room.id} type="button" onClick={() => setActiveId(room.id)} className={`w-full rounded-2xl p-3 text-start ${activeId === room.id ? 'bg-accent text-accent-fg' : 'bg-bg hover:text-accent'}`}><p className="truncate font-semibold">{room.name}</p><p className="mt-1 text-xs opacity-75">كود: <b dir="ltr">{room.invite_code}</b></p>{room.running_session && <p className="mt-1 text-xs font-semibold">جلسة جارية</p>}</button>)}</div>}
      </aside>
      <section className="glass-panel min-h-[600px] rounded-3xl p-5 sm:p-8">
        {roomError && <Notice tone="error">{roomError} <button type="button" className="underline" onClick={() => { void reloadRoomRef.current(); }}>إعادة تحميل الغرفة</button></Notice>}
        {!active ? <div className="grid min-h-[500px] place-items-center"><EmptyState title="ابدأ غرفة تركيز" description="الغرفة هي المساحة التي يزرع فيها أعضاء MED26 جلسة واحدة متزامنة." /></div> : roomLoading || loadedScope !== scope ? <LoadingBlock /> : <>
          <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5"><div><p className="text-xs text-muted">غرفة التركيز</p><h2 className="mt-1 text-2xl font-semibold">{active.name}</h2><p className="mt-2 text-sm text-muted">أرسل هذا الكود لزملائك: <strong className="rounded-lg bg-accent/10 px-2 py-1 font-mono tracking-widest text-accent" dir="ltr">{active.invite_code}</strong></p></div><div className="text-end text-sm text-muted">{members.length} أعضاء<div className="mt-2 flex flex-wrap justify-end gap-1">{members.slice(0, 5).map((member) => <span key={member.user_id} className="rounded-full bg-bg px-2 py-1 text-xs">{member.profile?.full_name || 'عضو'}</span>)}</div></div></header>
          <div className="mx-auto max-w-xl py-8 text-center">
            <div className={`mx-auto grid h-48 w-48 place-items-center rounded-full border-8 ${running ? 'border-accent/60 bg-accent/10 shadow-[0_0_60px_rgba(100,160,100,0.25)]' : 'border-border bg-bg'}`}><span className={`tree-growth-stage tree-growth-${treeGrowth} text-8xl ${running ? 'animate-pulse' : ''}`} aria-label={`نمو الشجرة ${treeGrowth + 1} من 4`}>{trees[running?.tree ?? tree]}</span></div>
            <p className="mt-5 text-sm text-muted">{running ? `الشجرة تنمو مع ${sessionMembers.length} مشاركين` : 'اختر شجرتك وابدأ جلسة مشتركة'}</p>
            {running ? <><p className="mt-3 text-6xl font-semibold tabular-nums text-accent" dir="ltr">{format(remaining)}</p>{remaining === 0 && <p role="status" className="mt-3 text-sm text-muted">{settling ? 'جارٍ تسجيل اكتمال الجلسة…' : 'انتهى الوقت، ننتظر تأكيد الخادم.'}</p>}<div className="mt-5 h-3 overflow-hidden rounded-full bg-bg"><div className="h-full rounded-full bg-accent transition-all" style={{ width: `${progress}%` }} /></div><div className="mt-5 flex flex-wrap justify-center gap-2">{sessionMembers.map((member) => <span key={member.user_id} className={`rounded-full px-3 py-1.5 text-xs ${member.status === 'gave_up' ? 'bg-red-100 text-red-700' : 'bg-bg text-muted'}`}>{member.profile?.full_name || 'عضو'} · {memberLabels[member.status]}</span>)}</div><ActionButton className="mt-6" variant="danger" disabled={act.busy || settling || remaining <= 0 || myMember?.status !== 'focusing'} onClick={giveUp}>إنهاء الجلسة وإذبال الشجرة</ActionButton></> : <>
              <label className="glass-control mx-auto mt-6 flex w-fit flex-wrap items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm"><span>مدة الجلسة (1–300 دقيقة)</span><input aria-label="مدة مخصصة بالدقائق" aria-describedby="focus-duration-help" aria-invalid={duration === null} type="number" min={1} max={300} step={1} inputMode="numeric" className="w-24 rounded-lg border border-border bg-bg px-2 py-1 text-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent" value={durationDraft} onChange={(event) => setDurationDraft(event.target.value)} /></label><p id="focus-duration-help" className={`mt-2 text-xs ${duration === null ? 'text-red-600' : 'text-muted'}`}>{duration === null ? 'أدخل عددًا صحيحًا من 1 إلى 300 دقيقة.' : `مدة الجلسة: ${duration / 60} دقيقة`}</p><div className="mt-3 flex flex-wrap justify-center gap-2">{(Object.keys(trees) as Array<keyof typeof trees>).map((key) => <button key={key} type="button" title={treeNames[key]} aria-label={treeNames[key]} aria-pressed={tree === key} className={`glass-control grid h-12 w-12 place-items-center rounded-2xl text-2xl ${tree === key ? 'bg-accent/15 ring-2 ring-accent' : ''}`} onClick={() => setTree(key)}>{trees[key]}</button>)}</div><ActionButton className="mt-6" variant="primary" disabled={act.busy || duration === null || !!roomError} onClick={start}>ازرعوا معًا</ActionButton></>}
          </div>
        </>}
      </section>
    </div>
  </>;
}
