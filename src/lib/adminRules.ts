// Pure admin rules: no browser, credentials or network dependencies.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export interface ActivityTarget {
  entity: string;
  entity_id: string | null;
  details: Record<string, unknown> | null;
}

/** Only local, known admin routes can be created from audit metadata. */
export function activityLink(item: ActivityTarget): string | null {
  const id = (value: unknown) => typeof value === 'string' && UUID.test(value) ? value : null;
  const entityId = id(item.entity_id);
  const details = item.details ?? {};
  if (item.entity === 'subjects' && entityId) return `/admin/subjects/${entityId}`;
  if (item.entity === 'lessons' && entityId) return `/admin/lessons/${entityId}`;
  if (item.entity === 'question_banks' && entityId) return `/admin/banks/${entityId}`;
  if (['questions', 'question_media', 'question_details', 'question_reports', 'quiz_attempts'].includes(item.entity)) {
    const bankId = id(details.bank_id);
    if (bankId) return `/admin/banks/${bankId}`;
  }
  if (['chat_channels', 'chat_channel_members', 'chat_messages'].includes(item.entity)) {
    const channelId = item.entity === 'chat_channels' ? entityId : id(details.channel_id);
    if (channelId) return `/admin/chat?channel=${channelId}`;
  }
  if (item.entity === 'profiles') return '/admin/team';
  if (['flashcards', 'flashcard_decks'].includes(item.entity)) return '/admin/platform?tab=decks';
  return null;
}

/** Quoting alone does not prevent Excel/LibreOffice formula execution. */
export function csvCell(value: unknown): string {
  let text = String(value ?? '');
  if (/^[\s\uFEFF]*[=+\-@]/u.test(text) || /^[\t\r\n]/u.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

/** PostgREST caps rows per response; never silently truncate an administrative list. */
export async function collectPages<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  pageSize = 500,
): Promise<T[]> {
  if (!Number.isInteger(pageSize) || pageSize < 1) throw new RangeError('invalid page size');
  const result: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await page(from, from + pageSize - 1);
    if (error) throw error;
    const rows = data ?? [];
    result.push(...rows);
    if (rows.length < pageSize) return result;
  }
}

export function mergeChatMessages<T extends { id: string; created_at: string }>(...groups: T[][]): T[] {
  const byId = new Map<string, T>();
  for (const group of groups) for (const message of group) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
}
