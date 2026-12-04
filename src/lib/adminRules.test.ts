import test from 'node:test';
import assert from 'node:assert/strict';
import { activityLink, collectPages, csvCell, mergeChatMessages } from './adminRules.ts';
const id = 'a0340000-0000-0000-0000-000000000001';

test('audit routes use known local paths and valid UUIDs only', () => {
  assert.equal(activityLink({ entity: 'subjects', entity_id: id, details: null }), `/admin/subjects/${id}`);
  assert.equal(activityLink({ entity: 'questions', entity_id: id, details: { bank_id: id } }), `/admin/banks/${id}`);
  assert.equal(activityLink({ entity: 'chat_messages', entity_id: id, details: { channel_id: id } }), `/admin/chat?channel=${id}`);
  assert.equal(activityLink({ entity: 'subjects', entity_id: 'javascript:alert(1)', details: null }), null);
  assert.equal(activityLink({ entity: 'questions', entity_id: id, details: { bank_id: '../../entry' } }), null);
  assert.equal(activityLink({ entity: 'unknown', entity_id: id, details: { path: 'https://evil.test' } }), null);
});
test('CSV cells escape quotes/newlines and neutralize spreadsheet formulas', () => {
  assert.equal(csvCell('A"B'), '"A""B"');
  for (const formula of ['=HYPERLINK("x")', '+cmd', '-cmd', '@SUM(1)', '  =1+1', '\t=1+1']) assert.ok(csvCell(formula).startsWith('"\''));
  assert.equal(csvCell('اسم عربي'), '"اسم عربي"');
  assert.equal(csvCell(null), '""');
});
test('administrative lists fetch beyond a server response cap', async () => {
  const calls: number[][] = [];
  const result = await collectPages(async (from, to) => {
    calls.push([from, to]);
    return { data: [0, 1, 2, 3, 4].slice(from, to + 1), error: null };
  }, 2);
  assert.deepEqual(result, [0, 1, 2, 3, 4]);
  assert.deepEqual(calls, [[0, 1], [2, 3], [4, 5]]);
});
test('a later page error fails the load instead of silently returning a partial list', async () => {
  const error = new Error('offline');
  await assert.rejects(collectPages(async (from) => ({ data: from ? null : [1, 2], error: from ? error : null }), 2), /offline/);
  await assert.rejects(collectPages(async () => ({ data: [], error: null }), 0), RangeError);
});
test('realtime arrivals survive initial fetch merge and duplicate IDs are removed', () => {
  const early = { id: 'a', created_at: '2026-01-01', body: 'old' };
  const late = { id: 'b', created_at: '2026-01-02', body: 'new' };
  assert.deepEqual(mergeChatMessages([early], [late]), [early, late]);
  assert.equal(mergeChatMessages([early, late], [late]).length, 2);
  assert.equal(mergeChatMessages([early], [{ ...early, body: 'enriched' }])[0].body, 'enriched');
});
