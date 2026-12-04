import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeError } from './errors.ts';
import { AiExplainError, edgeFailure } from './aiRequestErrors.ts';

test('AI explanation messages survive describeError instead of collapsing to generic failure', () => {
  for (const code of ['unauthorized', 'rate_limit', 'model_unavailable', 'provider_rejected',
    'incomplete_output', 'exam_open', 'migration_required']) {
    const error = new AiExplainError(code);
    assert.equal(describeError(error), error.message);
    assert.notEqual(error.message, 'تعذّر تنفيذ العملية. حاول مرة أخرى.');
  }
});
test('gateway 401 is diagnosed even with Supabase gateway-shaped JSON', async () => {
  assert.deepEqual(await edgeFailure({ context: new Response(JSON.stringify({ code: 401, message: 'Invalid JWT' }), { status: 401 }) }),
    { code: 'unauthorized', retryAfter: 0 });
});
test('safe Edge codes, retry header and hosted errors are decoded without echoing raw data', async () => {
  const context = new Response(JSON.stringify({ error: 'provider_rate_limited', retryAfter: 90, private: 'secret' }), { status: 429 });
  assert.deepEqual(await edgeFailure({ context }), { code: 'provider_rate_limited', retryAfter: 90 });
  assert.deepEqual(await edgeFailure({ context }), { code: 'provider_rate_limited', retryAfter: 90 });
  assert.deepEqual(await edgeFailure({ context: new Response('<html>private</html>', { status: 429, headers: { 'retry-after': '25' } }) }),
    { code: 'rate_limit', retryAfter: 25 });
  assert.deepEqual(await edgeFailure({ context: new Response('private', { status: 546, headers: { 'sb-error-code': 'WORKER_LIMIT' } }) }),
    { code: 'hosted_runtime_limit', retryAfter: 0 });
  assert.deepEqual(await edgeFailure(new Error('secret')), { code: 'network_error', retryAfter: 0 });
});
