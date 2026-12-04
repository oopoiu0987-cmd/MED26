import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

// Evaluate the real wrapper source with ONLY its Supabase import replaced.
// No credentials, browser globals, Supabase SDK initialization or network calls.
let moduleId = 0;
async function loadChat(fakeClient) {
  let source = readFileSync(new URL('./chat.ts', import.meta.url), 'utf8');
  source = source.replace("import { supabase } from './supabase';", 'const supabase = globalThis.__adminAuditClient;');
  source = source.replace("from './errors'", `from '${pathToFileURL(new URL('./errors.ts', import.meta.url).pathname).href}'`);
  source = source.replace("from './adminRules'", `from '${pathToFileURL(new URL('./adminRules.ts', import.meta.url).pathname).href}'`);
  globalThis.__adminAuditClient = fakeClient;
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = await import(`data:text/javascript;base64,${Buffer.from(compiled + `\n// ${moduleId++}`).toString('base64')}`);
  delete globalThis.__adminAuditClient;
  return module;
}
const channel = 'a0340000-0000-0000-0000-000000000010';
const user = 'a0340000-0000-0000-0000-000000000002';
const file = { name: 'a.pdf', type: 'application/pdf', size: 10 };
function fakeSend(insertError = null) {
  const calls = [];
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: user, email: 'a@example.test', user_metadata: {} } }, error: null }) },
    storage: { from: (bucket) => ({
      upload: async (path) => { calls.push(['upload', bucket, path]); return { error: null }; },
      remove: async (paths) => { calls.push(['remove', bucket, paths]); return { error: null }; },
      createSignedUrls: async () => { throw new Error('signing unavailable'); },
    }) },
    from: (table) => ({ insert: (row) => ({ select: () => ({ single: async () => {
      calls.push(['insert', table, row]);
      return { data: insertError ? null : { ...row, id: 'message', created_at: '2026-12-04' }, error: insertError };
    } }) }) }),
  };
  return { client, calls };
}
test('failed message insertion compensates the uploaded file without any real backend', async () => {
  const error = { code: '42501', message: 'denied' };
  const { client, calls } = fakeSend(error);
  const chat = await loadChat(client);
  await assert.rejects(chat.sendChatMessage(channel, user, 'text', file), (e) => e === error);
  const uploaded = calls.find((c) => c[0] === 'upload');
  assert.deepEqual(calls.find((c) => c[0] === 'remove')[2], [uploaded[2]]);
});
test('a committed message remains successful when URL signing fails', async () => {
  const { client, calls } = fakeSend();
  const chat = await loadChat(client);
  const message = await chat.sendChatMessage(channel, user, 'text', file);
  assert.equal(message.id, 'message');
  assert.equal(message.attachmentUrl, null);
  assert.equal(calls.filter((c) => c[0] === 'insert').length, 1);
  assert.equal(calls.filter((c) => c[0] === 'remove').length, 0);
});
test('stale/mismatched sender IDs are rejected before upload or insertion', async () => {
  const { client, calls } = fakeSend();
  const chat = await loadChat(client);
  await assert.rejects(chat.sendChatMessage(channel, 'other', 'text', file), /سجّل الدخول/);
  assert.equal(calls.length, 0);
});
test('delete cleanup trusts attachment metadata from the server, not a caller-supplied path', async () => {
  const calls = [];
  const chat = await loadChat({
    rpc: async (name, args) => { calls.push([name, args]); return { data: { path: 'real/path.pdf' }, error: null }; },
    storage: { from: () => ({ remove: async (paths) => { calls.push(paths); return { error: { message: 'offline' } }; } }) },
  });
  assert.equal(await chat.deleteChatMessage('message', 'evil/caller/path'), false);
  assert.deepEqual(calls[1], ['real/path.pdf']);
});
test('history uses the stable tuple cursor and staff RPC rather than a restricted profile join', async () => {
  const calls = [];
  const chat = await loadChat({ rpc: async (name, args) => {
    calls.push([name, args]);
    return { data: name === 'list_chat_messages' ? [
      { id: 'b', user_id: user, channel_id: channel, body: 'B', attachment: null, created_at: '2026-12-04T02:00:00Z' },
      { id: 'a', user_id: user, channel_id: channel, body: 'A', attachment: null, created_at: '2026-12-04T01:00:00Z' },
    ] : [{ id: user, full_name: 'Admin', email: 'a@example.test', role: 'admin' }], error: null };
  } });
  const rows = await chat.listChatMessages(channel, { id: 'cursor', created_at: '2026-12-04T03:00:00Z' });
  assert.deepEqual(rows.map((r) => r.id), ['a', 'b']);
  assert.equal(rows[0].profile.full_name, 'Admin');
  assert.deepEqual(calls[0], ['list_chat_messages', { p_channel: channel, p_limit: 100, p_before_created_at: '2026-12-04T03:00:00Z', p_before_id: 'cursor' }]);
  assert.equal(calls[1][0], 'list_chat_staff');
});
