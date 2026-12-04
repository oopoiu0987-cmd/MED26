import { useEffect, useMemo, useRef, useState, type TouchEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import ConfirmDialog from '../../components/ConfirmDialog';
import { mergeChatMessages } from '../../lib/adminRules';
import { describeError } from '../../lib/errors';
import Breadcrumbs from '../../components/Breadcrumbs';
import PageHeader from '../../components/PageHeader';
import EmptyState from '../../components/EmptyState';
import { ActionButton, LoadingBlock, Notice, inputCls } from '../../components/admin/ui';
import { useAuth } from '../../lib/auth';
import { useAction } from '../../lib/useAction';
import { useAsync } from '../../lib/useAsync';
import {
  addChatMember,
  createChatChannel,
  deleteChatMessage,
  listChatChannels,
  listChatStaffProfiles,
  CHAT_PAGE_SIZE,
  listChatMembers,
  listChatMessages,
  removeChatMember,
  sendChatMessage,
  subscribeToChatMessages,
  type ChatChannel,
  type ChatMember,
  type ChatMessage,
} from '../../lib/chat';

const dateText = (value: string) => new Intl.DateTimeFormat('ar-SA', {
  dateStyle: 'short', timeStyle: 'short',
}).format(new Date(value));

export default function ChatAdmin() {
  const { user, role } = useAuth();
  const act = useAction();
  const profiles = useAsync(listChatStaffProfiles, 'chat-profiles');
  const [searchParams, setSearchParams] = useSearchParams();
  const [channels, setChannels] = useState<ChatChannel[]>([]);
  const [channelsLoading, setChannelsLoading] = useState(true);
  const [channelsError, setChannelsError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(searchParams.get('channel'));
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;
  const sendingRef = useRef(false);
  const skipScrollRef = useRef(false);
  const deletedIdsRef = useRef(new Set<string>());
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<ChatMessage | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [members, setMembers] = useState<ChatMember[]>([]);
  const [loadingChat, setLoadingChat] = useState(false);
  const [body, setBody] = useState('');
  const [file, setFile] = useState<File | undefined>();
  const [showCreate, setShowCreate] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [channelName, setChannelName] = useState('');
  const [channelDescription, setChannelDescription] = useState('');
  const [memberToAdd, setMemberToAdd] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const touchStartX = useRef<number | null>(null);

  const active = channels.find((channel) => channel.id === activeId) ?? null;
  const staff = useMemo(
    () => (profiles.data ?? []).filter((profile) => profile.role === 'owner' || profile.role === 'admin'),
    [profiles.data],
  );
  const memberIds = new Set(members.map((member) => member.user_id));
  const canManageMembers = role === 'owner' || role === 'admin';

  const loadChannels = async () => {
    setChannelsLoading(true);
    setChannelsError(null);
    try {
      const rows = await listChatChannels();
      setChannels(rows);
      setActiveId((current) => current && rows.some((row) => row.id === current) ? current : rows[0]?.id ?? null);
    } catch {
      setChannelsError('تعذّر تحميل قنوات الشات. تحقق من اتصالك وإعداد ترحيلات الشات.');
    } finally {
      setChannelsLoading(false);
    }
  };

  useEffect(() => { void loadChannels(); }, []);
  useEffect(() => {
    const requested = searchParams.get('channel');
    if (requested && channels.some((channel) => channel.id === requested)) setActiveId(requested);
  }, [searchParams, channels]);

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      setMembers([]);
      return;
    }
    let alive = true;
    const deletedIds = new Set<string>();
    deletedIdsRef.current = deletedIds;
    setLoadingChat(true);
    setMessages([]);
    setMembers([]);
    setBody('');
    setFile(undefined);
    setMemberToAdd('');
    setHasOlder(false);
    setLoadingOlder(false);
    setPendingDelete(null);
    setWarning(null);
    void listChatMessages(activeId)
      .then((nextMessages) => { if (alive) { setMessages((current) => mergeChatMessages(nextMessages.filter((message) => !deletedIds.has(message.id)), current)); setHasOlder(nextMessages.length === CHAT_PAGE_SIZE); } })
      .catch((error) => { if (alive) act.setError(describeError(error)); })
      .finally(() => { if (alive) setLoadingChat(false); });
    void listChatMembers(activeId)
      .then((nextMembers) => { if (alive) setMembers(nextMembers); })
      .catch((error) => { if (alive) act.setError(describeError(error)); });
    const unsubscribe = subscribeToChatMessages(activeId, (message) => {
      if (!alive || deletedIds.has(message.id)) return;
      setMessages((current) => mergeChatMessages(current, [message]));
    }, (id) => { if (alive) { deletedIds.add(id); setMessages((current) => current.filter((message) => message.id !== id)); } });
    return () => { alive = false; unsubscribe(); };
  }, [activeId]);

  useEffect(() => {
    if (skipScrollRef.current) { skipScrollRef.current = false; return; }
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeId]);

  const create = async () => {
    const name = channelName.trim();
    if (!name) return;
    const id = await act.run(() => createChatChannel(name, channelDescription.trim()));
    if (id) {
      setChannelName('');
      setChannelDescription('');
      setShowCreate(false);
      await loadChannels();
      setActiveId(id);
    }
  };

  const send = async () => {
    if (!activeId || !user || sendingRef.current || act.busy || loadingChat || (!body.trim() && !file)) return;
    sendingRef.current = true;
    const channelId = activeId;
    const currentBody = body;
    const currentFile = file;
    setBody(''); setFile(undefined);
    try {
      const ok = await act.run(async () => {
        const message = await sendChatMessage(channelId, user.id, currentBody, currentFile);
        if (activeIdRef.current === channelId) setMessages((current) => mergeChatMessages(current, [message]));
        return true;
      });
      if (!ok && activeIdRef.current === channelId) { setBody(currentBody); setFile(currentFile); }
    } finally { sendingRef.current = false; }
  };

  const removeMessage = async (message: ChatMessage) => {
    const ok = await act.run(async () => {
      const cleaned = await deleteChatMessage(message.id);
      if (!cleaned) setWarning('حُذفت الرسالة، لكن تعذّر حذف مرفقها من التخزين. يمكن تنظيفه لاحقاً.');
      return true;
    });
    if (ok) { setMessages((current) => current.filter((item) => item.id !== message.id)); setPendingDelete(null); }
  };

  const loadOlder = async () => {
    if (!activeId || !messages[0] || loadingOlder) return;
    const channelId = activeId;
    setLoadingOlder(true);
    try {
      const older = await listChatMessages(channelId, messages[0]);
      if (activeIdRef.current === channelId) {
        skipScrollRef.current = true;
        setMessages((current) => mergeChatMessages(older.filter((message) => !deletedIdsRef.current.has(message.id)), current));
        setHasOlder(older.length === CHAT_PAGE_SIZE);
      }
    } catch (error) { if (activeIdRef.current === channelId) act.setError(describeError(error)); }
    finally { if (activeIdRef.current === channelId) setLoadingOlder(false); }
  };

  const handleMessageTouchStart = (event: TouchEvent<HTMLElement>) => {
    touchStartX.current = event.changedTouches[0]?.clientX ?? null;
  };

  const handleMessageTouchEnd = (event: TouchEvent<HTMLElement>, message: ChatMessage) => {
    const start = touchStartX.current;
    touchStartX.current = null;
    const end = event.changedTouches[0]?.clientX;
    if (!act.busy && start !== null && end !== undefined && Math.abs(end - start) > 80) setPendingDelete(message);
  };

  const addMember = async () => {
    if (!activeId || !memberToAdd || act.busy) return;
    const channelId = activeId;
    const done = await act.run(async () => {
      await addChatMember(channelId, memberToAdd);
      const next = await listChatMembers(channelId);
      if (activeIdRef.current === channelId) { setMemberToAdd(''); setMembers(next); }
      return true;
    });
    if (done) profiles.reload();
  };

  const removeMember = async (member: ChatMember) => {
    if (!activeId || act.busy) return;
    const channelId = activeId;
    await act.run(async () => {
      await removeChatMember(channelId, member.user_id);
      const next = await listChatMembers(channelId);
      if (activeIdRef.current === channelId) setMembers(next);
      return true;
    });
  };

  return (
    <>
      <Breadcrumbs items={[{ label: 'الإدارة', to: '/admin' }, { label: 'شات الإدارة' }]} />
      <PageHeader
        title="شات إدارة قنوات التجميعات والتدريبات"
        description="مساحة خاصة بالإداريين للتنسيق، مشاركة الصور والملفات، وإنشاء قنوات لكل تجميعة أو تدريب."
      />
      {act.error && <Notice tone="error">{act.error}</Notice>}
      {warning && <Notice tone="warning">{warning}</Notice>}
      {profiles.error && <Notice tone="error">تعذّر تحميل دليل الإداريين.</Notice>}
      {channelsError && <Notice tone="error">{channelsError}</Notice>}
      {channelsLoading && <LoadingBlock label="جارٍ تحميل القنوات…" />}
      {!channelsLoading && channelsError && (
        <EmptyState title="الشات غير جاهز بعد" description="تحقق من الاتصال وترحيلات الشات ثم أعد المحاولة." />
      )}
      {!channelsLoading && !channelsError && (
        <div className="grid min-h-[650px] gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="glass-panel rounded-3xl p-4">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="font-semibold">القنوات</h2>
              <ActionButton size="sm" variant="primary" onClick={() => setShowCreate((value) => !value)}>قناة جديدة</ActionButton>
            </div>
            {showCreate && (
              <div className="mb-4 space-y-3 rounded-2xl border border-border p-3">
                <input className={inputCls} placeholder="اسم القناة" maxLength={80} value={channelName} onChange={(event) => setChannelName(event.target.value)} />
                <textarea className={inputCls} rows={2} placeholder="وصف مختصر (اختياري)" maxLength={2000} value={channelDescription} onChange={(event) => setChannelDescription(event.target.value)} />
                <ActionButton size="sm" variant="primary" disabled={act.busy || !channelName.trim()} onClick={create}>إنشاء</ActionButton>
              </div>
            )}
            {channels.length === 0 ? (
              <p className="rounded-2xl bg-bg p-4 text-sm text-muted">لا توجد قنوات بعد. أنشئ أول قناة للتجميعات أو التدريبات.</p>
            ) : (
              <div className="space-y-2">
                {channels.map((channel) => (
                  <button key={channel.id} type="button" onClick={() => { setActiveId(channel.id); setSearchParams({ channel: channel.id }); }} className={`w-full rounded-2xl p-3 text-start transition ${channel.id === activeId ? 'bg-accent text-accent-fg' : 'bg-bg hover:border-accent/50 hover:text-accent'}`}>
                    <p className="truncate font-semibold"># {channel.name}</p>
                    {channel.description && <p className={`mt-1 truncate text-xs ${channel.id === activeId ? 'text-accent-fg/75' : 'text-muted'}`}>{channel.description}</p>}
                  </button>
                ))}
              </div>
            )}
          </aside>

          <section className="flex min-h-[650px] min-w-0 flex-col overflow-hidden rounded-3xl border border-border bg-surface/70">
            {!active ? (
              <div className="grid flex-1 place-items-center p-8 text-center text-muted">اختر قناة أو أنشئ قناة جديدة للبدء.</div>
            ) : (
              <>
                <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
                  <div><h2 className="font-semibold"># {active.name}</h2><p className="text-xs text-muted">{members.length} أعضاء · خاصة بالإدارة</p></div>
                  <ActionButton size="sm" variant="secondary" onClick={() => setShowMembers((value) => !value)}>الأعضاء</ActionButton>
                </header>
                {showMembers && (
                  <div className="border-b border-border bg-bg/60 p-4">
                    <div className="flex flex-wrap gap-2">
                      {canManageMembers && (
                        <>
                          <select className={`${inputCls} max-w-sm`} value={memberToAdd} onChange={(event) => setMemberToAdd(event.target.value)}>
                            <option value="">إضافة إداري إلى القناة…</option>
                            {staff.filter((profile) => !memberIds.has(profile.id)).map((profile) => <option key={profile.id} value={profile.id}>{profile.fullName || profile.email || 'إداري'}</option>)}
                          </select>
                          <ActionButton size="sm" variant="primary" disabled={!memberToAdd || act.busy} onClick={addMember}>إضافة</ActionButton>
                        </>
                      )}
                    </div>
                    <p className="mt-3 text-xs text-muted">قائمة الأعضاء للتنسيق فقط. جميع إداريي المنصة يمكنهم الوصول للقنوات؛ إزالة العضو لا تسحب صلاحيات الإدارة.</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {members.map((member) => <span key={member.user_id} className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-xs"><span>{member.profile?.full_name || member.profile?.email || 'عضو'}</span>{canManageMembers && member.role !== 'owner' && <button type="button" className="text-red-600" disabled={act.busy} onClick={() => void removeMember(member)} aria-label="إزالة العضو">×</button>}</span>)}
                    </div>
                  </div>
                )}
                <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-6">
                  {hasOlder && <ActionButton size="sm" disabled={loadingOlder || loadingChat} onClick={() => void loadOlder()}>{loadingOlder ? "جارٍ التحميل…" : "عرض الرسائل الأقدم"}</ActionButton>}
                  {loadingChat && <LoadingBlock label="جارٍ تحميل الرسائل…" />}
                  {!loadingChat && messages.length === 0 && <p className="py-16 text-center text-sm text-muted">لا توجد رسائل بعد. ابدأ المحادثة.</p>}
                  {messages.map((message) => {
                    const mine = message.user_id === user?.id;
                    const canDelete = role === 'admin' || role === 'owner';
                    return <article key={message.id} onTouchStart={handleMessageTouchStart} onTouchEnd={(event) => handleMessageTouchEnd(event, message)} className={`flex ${mine ? 'justify-start' : 'justify-end'}`}><div className={`max-w-[85%] rounded-3xl px-4 py-3 ${mine ? 'bg-accent text-accent-fg' : 'bg-bg'}`}><div className="mb-1 flex items-center gap-2 text-[11px] opacity-75"><span>{mine ? 'أنت' : message.profile?.full_name || message.profile?.email || (message.user_id ? 'إداري سابق' : 'مستخدم محذوف')}</span><time dir="ltr">{dateText(message.created_at)}</time>{canDelete && <button type="button" className="ms-auto text-current/70 hover:text-red-500" disabled={act.busy} onClick={() => setPendingDelete(message)} aria-label="حذف الرسالة" title="حذف الرسالة">حذف</button>}</div>{message.body && <p className="whitespace-pre-wrap text-sm leading-relaxed">{message.body}</p>}{message.attachment && <a className="mt-2 block rounded-2xl border border-current/20 p-3 text-xs underline" href={message.attachmentUrl ?? undefined} aria-disabled={!message.attachmentUrl} target="_blank" rel="noreferrer">{message.attachment.name} · {Math.ceil(message.attachment.size / 1024)} KB{!message.attachmentUrl && " · رابط الملف غير متاح؛ أعد تحميل القناة"}</a>}</div></article>;
                  })}
                  <div ref={bottomRef} />
                </div>
                <div className="border-t border-border p-3 sm:p-4">
                  {file && <div className="mb-2 flex items-center justify-between rounded-xl bg-bg px-3 py-2 text-xs"><span className="truncate">{file.name}</span><button type="button" className="text-red-600" onClick={() => setFile(undefined)}>إزالة</button></div>}
                  <div className="flex items-end gap-2">
                    <textarea className={`${inputCls} min-h-12 resize-none`} rows={2} maxLength={10000} disabled={act.busy || loadingChat} placeholder="اكتب رسالة…" value={body} onChange={(event) => setBody(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send(); } }} />
                    <label className="grid min-h-12 shrink-0 cursor-pointer place-items-center rounded-xl border border-border px-3 text-sm hover:border-accent"><span aria-hidden="true">＋</span><input type="file" disabled={act.busy || loadingChat} className="sr-only" onChange={(event) => { setFile(event.target.files?.[0]); event.target.value = ''; }} /></label>
                    <ActionButton variant="primary" disabled={act.busy || loadingChat || (!body.trim() && !file)} onClick={() => void send()}>إرسال</ActionButton>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      )}
      {pendingDelete && <ConfirmDialog title="حذف الرسالة؟" message="سيتم حذف الرسالة ومرفقها نهائياً. لا يمكن التراجع عن هذا الإجراء." confirmLabel="حذف" danger busy={act.busy} onCancel={() => setPendingDelete(null)} onConfirm={() => removeMessage(pendingDelete)} />}
      <p className="mt-4 text-xs text-muted">الدردشة متاحة فقط لحسابات المالك والمشرفين. للعودة إلى لوحة الإدارة: <Link to="/admin" className="text-accent hover:underline">لوحة الإدارة</Link></p>
    </>
  );
}
