import { useEffect, useMemo, useRef, useState, type TouchEvent } from 'react';
import { Link } from 'react-router-dom';
import Breadcrumbs from '../../components/Breadcrumbs';
import PageHeader from '../../components/PageHeader';
import EmptyState from '../../components/EmptyState';
import { ActionButton, LoadingBlock, Notice, inputCls } from '../../components/admin/ui';
import { listProfiles } from '../../lib/admin';
import { useAuth } from '../../lib/auth';
import { useAction } from '../../lib/useAction';
import { useAsync } from '../../lib/useAsync';
import {
  addChatMember,
  createChatChannel,
  deleteChatMessage,
  listChatChannels,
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
  const profiles = useAsync(listProfiles, 'chat-profiles');
  const [channels, setChannels] = useState<ChatChannel[]>([]);
  const [channelsLoading, setChannelsLoading] = useState(true);
  const [channelsError, setChannelsError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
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
  const canManageMembers = role === 'owner' || members.some((member) => member.user_id === user?.id && member.role === 'owner');

  const loadChannels = async () => {
    setChannelsLoading(true);
    setChannelsError(null);
    try {
      const rows = await listChatChannels();
      setChannels(rows);
      setActiveId((current) => current && rows.some((row) => row.id === current) ? current : rows[0]?.id ?? null);
    } catch {
      setChannelsError('تعذّر تحميل قنوات الشات. تأكد من تشغيل migration 0012 في Supabase.');
    } finally {
      setChannelsLoading(false);
    }
  };

  useEffect(() => { void loadChannels(); }, []);

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      setMembers([]);
      return;
    }
    let alive = true;
    setLoadingChat(true);
    setMessages([]);
    void listChatMessages(activeId)
      .then((nextMessages) => { if (alive) setMessages(nextMessages); })
      .catch((error) => { if (alive) act.setError(error instanceof Error ? error.message : 'تعذّر تحميل الرسائل.'); })
      .finally(() => { if (alive) setLoadingChat(false); });
    void listChatMembers(activeId)
      .then((nextMembers) => { if (alive) setMembers(nextMembers); })
      .catch((error) => { if (alive) act.setError(error instanceof Error ? error.message : 'تعذّر تحميل أعضاء القناة.'); });
    const unsubscribe = subscribeToChatMessages(activeId, (message) => {
      if (!alive) return;
      setMessages((current) => current.some((item) => item.id === message.id) ? current : [...current, message]);
    });
    return () => { alive = false; unsubscribe(); };
  }, [activeId]);

  useEffect(() => {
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
    if (!activeId || !user || (!body.trim() && !file)) return;
    const currentBody = body;
    const currentFile = file;
    setBody('');
    setFile(undefined);
    const ok = await act.run(async () => {
      await sendChatMessage(activeId, user.id, currentBody, currentFile);
      setMessages(await listChatMessages(activeId));
      return true;
    });
    if (ok === undefined) {
      setBody(currentBody);
      setFile(currentFile);
    }
  };

  const removeMessage = async (message: ChatMessage) => {
    if (!activeId) return;
    const ok = await act.run(async () => {
      await deleteChatMessage(message.id, message.attachment?.path);
      return true;
    });
    if (ok) setMessages((current) => current.filter((item) => item.id !== message.id));
  };

  const handleMessageTouchStart = (event: TouchEvent<HTMLElement>) => {
    touchStartX.current = event.changedTouches[0]?.clientX ?? null;
  };

  const handleMessageTouchEnd = (event: TouchEvent<HTMLElement>, message: ChatMessage) => {
    const start = touchStartX.current;
    touchStartX.current = null;
    const end = event.changedTouches[0]?.clientX;
    if (start !== null && end !== undefined && Math.abs(end - start) > 80) void removeMessage(message);
  };

  const addMember = async () => {
    if (!activeId || !memberToAdd) return;
    const done = await act.run(async () => {
      await addChatMember(activeId, memberToAdd);
      return true;
    });
    if (done) {
      setMemberToAdd('');
      setMembers(await listChatMembers(activeId));
    }
  };

  const removeMember = async (member: ChatMember) => {
    if (!activeId) return;
    const done = await act.run(async () => {
      await removeChatMember(activeId, member.user_id);
      return true;
    });
    if (done) setMembers(await listChatMembers(activeId));
  };

  return (
    <>
      <Breadcrumbs items={[{ label: 'الإدارة', to: '/admin' }, { label: 'شات الإدارة' }]} />
      <PageHeader
        title="شات إدارة قنوات التجميعات والتدريبات"
        description="مساحة خاصة بالإداريين للتنسيق، مشاركة الصور والملفات، وإنشاء قنوات لكل تجميعة أو تدريب."
      />
      {act.error && <Notice tone="error">{act.error}</Notice>}
      {channelsError && <Notice tone="error">{channelsError}</Notice>}
      {channelsLoading && <LoadingBlock label="جارٍ تحميل القنوات…" />}
      {!channelsLoading && channelsError && (
        <EmptyState title="الشات غير جاهز بعد" description="شغّل ملف migration/0012_admin_chat.sql في Supabase ثم أعد تحميل الصفحة." />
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
                <input className={inputCls} placeholder="اسم القناة" value={channelName} onChange={(event) => setChannelName(event.target.value)} />
                <textarea className={inputCls} rows={2} placeholder="وصف مختصر (اختياري)" value={channelDescription} onChange={(event) => setChannelDescription(event.target.value)} />
                <ActionButton size="sm" variant="primary" disabled={act.busy || !channelName.trim()} onClick={create}>إنشاء</ActionButton>
              </div>
            )}
            {channels.length === 0 ? (
              <p className="rounded-2xl bg-bg p-4 text-sm text-muted">لا توجد قنوات بعد. أنشئ أول قناة للتجميعات أو التدريبات.</p>
            ) : (
              <div className="space-y-2">
                {channels.map((channel) => (
                  <button key={channel.id} type="button" onClick={() => setActiveId(channel.id)} className={`w-full rounded-2xl p-3 text-start transition ${channel.id === activeId ? 'bg-accent text-accent-fg' : 'bg-bg hover:border-accent/50 hover:text-accent'}`}>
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
                    <div className="mt-3 flex flex-wrap gap-2">
                      {members.map((member) => <span key={member.user_id} className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-xs"><span>{member.profile?.full_name || member.profile?.email || 'عضو'}</span>{canManageMembers && member.role !== 'owner' && <button type="button" className="text-red-600" onClick={() => void removeMember(member)} aria-label="إزالة العضو">×</button>}</span>)}
                    </div>
                  </div>
                )}
                <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-6">
                  {loadingChat && <LoadingBlock label="جارٍ تحميل الرسائل…" />}
                  {!loadingChat && messages.length === 0 && <p className="py-16 text-center text-sm text-muted">لا توجد رسائل بعد. ابدأ المحادثة.</p>}
                  {messages.map((message) => {
                    const mine = message.user_id === user?.id;
                    const canDelete = role === 'admin' || role === 'owner';
                    return <article key={message.id} onTouchStart={handleMessageTouchStart} onTouchEnd={(event) => handleMessageTouchEnd(event, message)} className={`flex ${mine ? 'justify-start' : 'justify-end'}`}><div className={`max-w-[85%] rounded-3xl px-4 py-3 ${mine ? 'bg-accent text-accent-fg' : 'bg-bg'}`}><div className="mb-1 flex items-center gap-2 text-[11px] opacity-75"><span>{mine ? 'أنت' : message.profile?.full_name || message.profile?.email || 'إداري'}</span><time dir="ltr">{dateText(message.created_at)}</time>{canDelete && <button type="button" className="ms-auto text-current/70 hover:text-red-500" onClick={() => void removeMessage(message)} aria-label="حذف الرسالة" title="حذف الرسالة">حذف</button>}</div>{message.body && <p className="whitespace-pre-wrap text-sm leading-relaxed">{message.body}</p>}{message.attachment && <a className="mt-2 block rounded-2xl border border-current/20 p-3 text-xs underline" href={message.attachmentUrl ?? '#'} target="_blank" rel="noreferrer">{message.attachment.name} · {Math.ceil(message.attachment.size / 1024)} KB</a>}</div></article>;
                  })}
                  <div ref={bottomRef} />
                </div>
                <div className="border-t border-border p-3 sm:p-4">
                  {file && <div className="mb-2 flex items-center justify-between rounded-xl bg-bg px-3 py-2 text-xs"><span className="truncate">{file.name}</span><button type="button" className="text-red-600" onClick={() => setFile(undefined)}>إزالة</button></div>}
                  <div className="flex items-end gap-2">
                    <textarea className={`${inputCls} min-h-12 resize-none`} rows={2} placeholder="اكتب رسالة…" value={body} onChange={(event) => setBody(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send(); } }} />
                    <label className="grid min-h-12 shrink-0 cursor-pointer place-items-center rounded-xl border border-border px-3 text-sm hover:border-accent"><span aria-hidden="true">＋</span><input type="file" className="sr-only" onChange={(event) => setFile(event.target.files?.[0])} /></label>
                    <ActionButton variant="primary" disabled={act.busy || (!body.trim() && !file)} onClick={() => void send()}>إرسال</ActionButton>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      )}
      <p className="mt-4 text-xs text-muted">الدردشة متاحة فقط لحسابات المالك والمشرفين. للعودة إلى لوحة الإدارة: <Link to="/admin" className="text-accent hover:underline">لوحة الإدارة</Link></p>
    </>
  );
}
