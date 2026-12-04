import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
let moduleId = 0;
async function loadAdmin(fakeClient) {
  const source = readFileSync(new URL('./admin.ts', import.meta.url), 'utf8')
    .replace("import { supabase } from './supabase';", 'const supabase = globalThis.__adminAuditClient;');
  let compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  compiled = compiled.replace(/from (['"])(\.\/[^'"]+)\1/g, (_, quote, path) => `from ${quote}${new URL(path + '.ts', import.meta.url).href}${quote}`);
  globalThis.__adminAuditClient = fakeClient;
  const module = await import(`data:text/javascript;base64,${Buffer.from(compiled + `\n// ${moduleId++}`).toString('base64')}`);
  delete globalThis.__adminAuditClient;
  return module;
}
function deletionClient(deleteError = null, imageError = null) {
  const calls = [];
  return { calls, client: {
    from(table) {
      let deleting = false;
      const query = {
        select() { return query; }, eq() { return query; }, in() { return query; }, order() { return query; }, range() { return query; },
        delete() { deleting = true; return query; },
        then(resolve, reject) {
          if (deleting) calls.push(['delete', table]);
          return Promise.resolve({
            data: deleting ? (deleteError ? null : [{ id: 'bank' }]) : table === 'question_banks' ? [{ id: 'bank', pdf_path: 'bank/source.pdf' }] : [{ path: 'question/image.webp' }],
            error: deleting ? deleteError : null,
          }).then(resolve, reject);
        },
      }; return query;
    },
    storage: { from: (bucket) => ({ remove: async (paths) => { calls.push(['remove', bucket, paths]); return { error: bucket === 'question-images' ? imageError : null }; } }) },
  } };
}
test('bank deletion cleans PDFs and question images only AFTER database deletion succeeds', async () => {
  const { client, calls } = deletionClient();
  const admin = await loadAdmin(client);
  assert.deepEqual(await admin.deleteBank('bank'), { orphanedPdfs: [], orphanedImages: [] });
  assert.deepEqual(calls, [['delete', 'question_banks'], ['remove', 'question-pdfs', ['bank/source.pdf']], ['remove', 'question-images', ['question/image.webp']]]);
});
test('denied database deletion does not remove referenced storage files', async () => {
  const error = { code: '42501' };
  const { client, calls } = deletionClient(error);
  const admin = await loadAdmin(client);
  await assert.rejects(admin.deleteBank('bank'), (e) => e === error);
  assert.deepEqual(calls, [['delete', 'question_banks']]);
});
test('image cleanup failure is reported independently of a successful DB/PDF deletion', async () => {
  const { client } = deletionClient(null, { message: 'offline' });
  const admin = await loadAdmin(client);
  assert.deepEqual(await admin.deleteBank('bank'), { orphanedPdfs: [], orphanedImages: ['question/image.webp'] });
});
test('reordering active questions is one RPC and leaves archived slots intact', async () => {
  const calls = [];
  const admin = await loadAdmin({ rpc: async (name, args) => { calls.push([name, args]); return { error: null }; } });
  await admin.moveItem('questions', 'position', ['q1', 'archived', 'q2'], 0, 1, ['q1', 'q2']);
  assert.deepEqual(calls, [['staff_reorder_content', { p_table: 'questions', p_ids: ['q2', 'archived', 'q1'] }]]);
});
test('team directory reads all pages instead of stopping at the PostgREST row cap', async () => {
  const ranges = [];
  const profiles = Array.from({ length: 1001 }, (_, i) => ({ id: String(i), email: null, full_name: 'User', role: 'student' }));
  const admin = await loadAdmin({ from: () => {
    const query = { select: () => query, order: () => query, range: async (from, to) => { ranges.push([from, to]); return { data: profiles.slice(from, to + 1), error: null }; } };
    return query;
  } });
  assert.equal((await admin.listProfiles()).length, 1001);
  assert.deepEqual(ranges, [[0, 499], [500, 999], [1000, 1499]]);
});
