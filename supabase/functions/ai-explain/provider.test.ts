import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boundedProviderJson, clearModelCache, discoverModels, finalText, generationConfig,
  providerDiagnostic, selectModels } from './provider.ts';
import { reviewShape } from '../ai-import/core.ts';
const item = (name: string, methods = ['generateContent']) => ({ name: `models/${name}`, supportedGenerationMethods: methods });

test('catalog chooses actual stable Flash/lite models, excludes non-generation, Pro and media models', () => {
  assert.deepEqual(selectModels({ models: [item('gemini-2.5-flash'), item('gemini-3.6-flash'),
    item('gemini-3.6-flash-lite'), item('gemini-4-flash-preview'), item('gemini-5-pro'),
    item('gemini-3.6-flash-preview-image-generation'), item('gemini-6-flash', ['embedContent']), item('../private')] }),
    [{ name: 'gemini-2.5-flash' }, { name: 'gemini-3.6-flash-lite' }, { name: 'gemini-3.6-flash' }]);
});
test('output budget is capped by catalog and thinking is not allowed to consume all 2.5 output tokens', () => {
  assert.deepEqual(generationConfig({ name: 'gemini-2.5-flash', outputTokenLimit: 2048 }, 2400),
    { maxOutputTokens: 2048, thinkingConfig: { thinkingBudget: 0 } });
  assert.deepEqual(generationConfig({ name: 'gemini-3.6-flash' }, 2400),
    { maxOutputTokens: 2400, thinkingConfig: { thinkingLevel: 'minimal' } });
});
test('final text excludes thinking, joins split final parts, rejects MAX_TOKENS and empty answers', () => {
  const output = { candidates: [{ finishReason: 'STOP', content: { parts: [
    { thought: true, text: 'PRIVATE THOUGHT' }, { text: 'شرح ' }, { text: 'كامل' }] } }] };
  assert.equal(finalText(output), 'شرح كامل');
  assert.throws(() => finalText({ candidates: [{ ...output.candidates[0], finishReason: 'MAX_TOKENS' }] }));
  for (const value of [null, {}, { candidates: [{ finishReason: 'STOP', content: { parts: [{ thought: true, text: 'hidden' }] } }] }])
    assert.throws(() => finalText(value));
});
test('bounded reader rejects oversized provider bodies', async () => {
  await assert.rejects(boundedProviderJson(new Response('x'.repeat(50)), 10));
});
test('catalog uses API key header, caches discovery, bounds pages, and fails closed when no Flash exists', async () => {
  const original = globalThis.fetch; const info = console.info; console.info = () => {};
  let calls = 0; let empty = false;
  globalThis.fetch = async (input, init) => {
    calls++;
    const req = new Request(input, init);
    assert.equal(req.headers.get('x-goog-api-key'), 'fake-only');
    assert.ok(!req.url.includes('fake-only'));
    return Response.json({ models: empty ? [item('gemini-9-pro')] : [item('gemini-3.6-flash')] });
  };
  try {
    clearModelCache();
    const [a, b] = await Promise.all([discoverModels('fake-only'), discoverModels('fake-only')]);
    assert.deepEqual(a, [{ name: 'gemini-3.6-flash' }]); assert.deepEqual(a, b); assert.equal(calls, 1);
    await discoverModels('fake-only'); assert.equal(calls, 1);
    clearModelCache(); empty = true;
    await assert.rejects(discoverModels('fake-only'), /model_unavailable/);
  } finally { globalThis.fetch = original; console.info = info; clearModelCache(); }
});
test('diagnostics preserve controlled actual model names but never raw provider messages', () => {
  const log = providerDiagnostic(404, 'gemini-2.5-flash', { error: { status: 'NOT_FOUND', message: 'SECRET' } });
  assert.equal(log.model, 'gemini-2.5-flash'); assert.equal(log.reason, 'model_not_found');
  assert.ok(!JSON.stringify(log).includes('SECRET'));
});
test('old malformed reviews are rejected without deleting data; incomplete editable drafts are allowed', () => {
  assert.equal(reviewShape({}), false);
  assert.equal(reviewShape({ body: '', choices: ['', ''], correctIndex: null, explanation: '', distractors: ['', ''],
    highYield: '', sourcePage: 1, warning: '', imageDependent: false, answerEvidence: '', selected: false, reviewed: false }), true);
});
