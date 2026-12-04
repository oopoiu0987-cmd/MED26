// Exercise the actual Supabase query builder with a fake HTTP transport, never a live service.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { createClient } from '@supabase/supabase-js';

let sequence = 0;
async function library(handler) {
  const requests = [];
  const api = createClient('https://focus.invalid', 'local-test-placeholder', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (input, init) => {
      const url = new URL(String(input));
      requests.push({ url, body: init?.body ? JSON.parse(init.body) : null });
      const result = handler(url, init);
      return new Response(JSON.stringify(result.data), { status: result.status ?? 200, headers: { 'Content-Type': 'application/json' } });
    } },
  });
  globalThis.__focusTestClient = api;
  let source = readFileSync('src/lib/focusRooms.ts', 'utf8')
    .replace("import { supabase } from './supabase';", 'const supabase = globalThis.__focusTestClient;')
    .replace("import { UserError } from './errors';", `import { UserError } from '${pathToFileURL(`${process.cwd()}/src/lib/errors.ts`).href}';`);
  source = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  const module = await import(`data:text/javascript;base64,${Buffer.from(`${source}\n// fixture ${sequence++}`).toString('base64')}`);
  delete globalThis.__focusTestClient;
  return { module, requests };
}

test('rooms use a left session embed and retain rooms without a running session', async () => {
  const { module, requests } = await library(() => ({ data: [
    { id: 'active', name: 'Active room', focus_sessions: [{ id: 'session', ends_at: '2026-01-01T00:01:00Z' }] },
    { id: 'empty', name: 'Empty room', focus_sessions: [] },
  ] }));
  const rooms = await module.listFocusRooms();
  assert.equal(rooms.length, 2);
  assert.equal(rooms[0].running_session.id, 'session');
  assert.equal(rooms[1].running_session, null);
  assert.equal(requests[0].url.searchParams.get('focus_sessions.status'), 'eq.running');
  assert.equal(requests[0].url.searchParams.get('archived_at'), 'is.null');
  assert.match(requests[0].url.searchParams.get('select'), /focus_sessions\(id,ends_at\)/);
  assert.doesNotMatch(requests[0].url.searchParams.get('select'), /!inner/);
});

test('member reads call only authorized scoped RPCs, not private profile joins', async () => {
  const { module, requests } = await library(() => ({ data: [{ user_id: 'a', profile: { full_name: 'Student', email: null } }] }));
  const roomMembers = await module.listFocusMembers('room');
  const sessionMembers = await module.listSessionMembers('session');
  assert.equal(roomMembers[0].profile.email, null);
  assert.equal(sessionMembers[0].profile.full_name, 'Student');
  assert.equal(requests[0].url.pathname, '/rest/v1/rpc/get_focus_room_members');
  assert.deepEqual(requests[0].body, { p_room: 'room' });
  assert.equal(requests[1].url.pathname, '/rest/v1/rpc/get_focus_session_members');
  assert.deepEqual(requests[1].body, { p_session: 'session' });
});

test('invalid input never reaches HTTP and valid endpoints preserve argument values', async () => {
  const { module, requests } = await library(() => ({ data: 'id' }));
  for (const seconds of [0, 59, 18001, 90.5, NaN, Infinity]) await assert.rejects(() => module.startFocusSession('room', seconds, 'rose'));
  await assert.rejects(() => module.createFocusRoom(' '));
  await assert.rejects(() => module.createFocusRoom('a'.repeat(81)));
  await assert.rejects(() => module.joinFocusRoom('ABC'));
  assert.equal(requests.length, 0);
  await module.startFocusSession('room', 18000, 'lavender');
  await module.joinFocusRoom(' ab12cd ');
  await module.createFocusRoom('  room  ');
  assert.deepEqual(requests[0].body, { p_room: 'room', p_duration_seconds: 18000, p_tree: 'lavender' });
  assert.deepEqual(requests[1].body, { p_code: 'AB12CD' });
  assert.deepEqual(requests[2].body, { p_name: 'room' });
});

test('missing migration errors are actionable rather than silent empty room data', async () => {
  const { module } = await library(() => ({ status: 404, data: { code: 'PGRST202', message: 'Could not find the function' } }));
  await assert.rejects(() => module.listFocusMembers('room'), /تحديث قاعدة البيانات/);
});

test('completion and give-up use the intended idempotent RPCs and translate server clock delay', async () => {
  const { module, requests } = await library((url) => url.pathname.endsWith('complete_focus_session')
    ? { status: 400, data: { code: '22023', message: 'session is still running' } }
    : { data: null });
  await assert.rejects(() => module.completeFocusSession('session'), /الوقت لم ينتهِ على الخادم/);
  await module.giveUpFocusSession('session');
  assert.deepEqual(requests[0].body, { p_session: 'session' });
  assert.equal(requests[1].url.pathname, '/rest/v1/rpc/give_up_focus_session');
});
