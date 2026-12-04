import { PDFDocument } from 'npm:pdf-lib@1.17.1';
// Entirely fake local service; no real credentials and no outbound network calls.
Deno.env.set('SUPABASE_URL', 'https://supabase.invalid');
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'test-only-service-placeholder');
Deno.env.set('GEMINI_API_KEY', 'test-only-provider-placeholder');
// Environment values must not broaden the fixed production CORS allowlist.
Deno.env.set('AI_IMPORT_ALLOWED_ORIGINS', 'https://evil.invalid');
Deno.env.set('AI_IMPORT_MODEL', 'gemini-3.8-flash');
const { handler } = await import('./handler.ts');
const user = '00000000-0000-0000-0000-000000000001',
  bank = '00000000-0000-0000-0000-000000000010',
  jobId = '00000000-0000-0000-0000-000000000020';
function assert(value: unknown, message: string) {
  if (!value) throw new Error(message);
}
Deno.test(
  'handler verifies JWT and DB roles, bounds requests, rejects malformed PDFs and provider failures',
  async () => {
    const realFetch = globalThis.fetch;
    const originalInfo = console.info;
    const diagnosticLogs: string[] = [];
    console.info = (...values: unknown[]) => {
      diagnosticLogs.push(JSON.stringify(values));
    };
    let role = 'admin',
      anonymous = false,
      invalidToken = false,
      malformed = false,
      providerStatus = 200,
      finishReason = 'STOP',
      completed = false,
      timedOut = false;
    let providerCalls = 0,
      finishes = 0,
      claimError = false,
      claimLimit = false,
      finishFail = false,
      claims = 0;
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const bytes = new Uint8Array(await pdf.save());
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const sha = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    const q = {
      body: 'Which?',
      choices: ['A', 'B'],
      correctIndex: 0,
      explanation: 'Rationale',
      distractors: ['Correct', 'Incorrect'],
      highYield: 'Point',
      sourcePage: 1,
      warning: '',
      imageDependent: false,
      answerEvidence: '1: A',
    };
    const output = { complete: true, questions: [q], warnings: [] };
    const json = (v: unknown, status = 200) =>
      new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json' } });
    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = input instanceof Request ? input : new Request(input, init);
      const path = new URL(req.url).pathname;
      if (path === '/auth/v1/user')
        return invalidToken
          ? json({ message: 'invalid JWT' }, 401)
          : json({
              id: user,
              is_anonymous: anonymous,
              aud: 'authenticated',
              role: 'authenticated',
              email: 'test@example.test',
            });
      if (path === '/rest/v1/profiles') return json({ role });
      if (path.includes('/rpc/ai_import_guard') || path.includes('/rpc/ai_import_source')) return json(null);
      if (path.includes('/rpc/ai_import_claim')) {
        claims++;
        return claimLimit
          ? json({ message: 'retry_limit' }, 400)
          : claimError
            ? json({ message: 'rate_limit', details: '90' }, 400)
            : json({ lease: jobId, index: 0, part: 0, start: 1, end: 1, count: 1, adaptive: false });
      }
      if (path.includes('/rpc/ai_import_finish')) {
        const b = await req.json();
        if (finishFail && b.p_result) return json({ message: 'database temporarily unavailable' }, 500);
        if (b.p_result) {
          completed = true;
          finishes++;
        }
        return json(true);
      }
      if (path === '/rest/v1/ai_import_jobs')
        return json({
          id: jobId,
          user_id: user,
          bank_id: bank,
          bucket: 'question-pdfs',
          path: `${bank}/source.pdf`,
          sha256: sha,
          mode: 'extract',
          requested_count: 1,
          page_count: 1,
          covered_pages: 1,
          total_batches: 1,
          next_batch: completed ? 1 : 0,
          status: completed ? 'complete' : 'pending',
          key_pages: [],
        });
      if (path === '/rest/v1/ai_import_batches')
        return json(completed ? [{ batch_index: 0, result: output }] : []);
      if (path.includes('/storage/v1/object/'))
        return new Response(malformed ? 'not a PDF' : bytes, {
          headers: { 'Content-Type': 'application/pdf' },
        });
      if (path === '/v1beta/models') return json({ models: [
        { name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent'] },
      ] });
      if (req.url.startsWith('https://generativelanguage.googleapis.com/')) {
        providerCalls++;
        if (timedOut) throw new DOMException('mock timeout', 'TimeoutError');
        assert(req.url.includes('/gemini-3.6-flash:generateContent'), 'Wrong model');
        const body = await req.json();
        assert(body.contents[0].parts[0].inlineData.mimeType === 'application/pdf', 'Native PDF missing');
        assert(body.generationConfig.responseJsonSchema, 'Structured schema missing');
        return providerStatus === 200
          ? json({ candidates: [{ finishReason, content: { parts: [{ text: JSON.stringify(output) }] } }] })
          : new Response(
              JSON.stringify({
                error: {
                  status: providerStatus === 429 ? 'RESOURCE_EXHAUSTED' : 'UNAVAILABLE',
                  message: 'PRIVATE_RAW_PROVIDER_RESPONSE test-only-provider-placeholder test-jwt',
                },
              }),
              { status: providerStatus, headers: { 'Retry-After': '90' } },
            );
      }
      throw new Error('Unexpected network route');
    };
    const call = (body: unknown, token = 'test-jwt', origin = 'https://poetic-daffodil-d1058f.netlify.app') =>
      handler(
        new Request('http://local/ai-import', {
          method: 'POST',
          headers: {
            authorization: token ? `Bearer ${token}` : '',
            origin,
            'content-type': 'application/json',
          },
          body: JSON.stringify(body),
        }),
      );
    try {
      for (const origin of [
        'https://oopoiu0987-cmd.github.io',
        'https://poetic-daffodil-d1058f.netlify.app',
        'https://deploy-preview-3--poetic-daffodil-d1058f.netlify.app',
      ]) {
        const preflight = await handler(
          new Request('http://local/ai-import', { method: 'OPTIONS', headers: { origin } }),
        );
        assert(preflight.status === 204 && (await preflight.text()) === '', 'Permitted preflight failed');
        assert(preflight.headers.get('Access-Control-Allow-Origin') === origin, 'Exact origin not echoed');
        assert(preflight.headers.get('Vary') === 'Origin', 'Vary missing');
        assert(
          (await call({ action: 'status', jobId }, 'test-jwt', origin)).status === 200,
          'Allowed origin denied',
        );
      }
      for (const origin of [
        '',
        'null',
        'https://evil.invalid',
        'http://localhost:5173',
        'https://deploy-preview-4--poetic-daffodil-d1058f.netlify.app',
        'https://poetic-daffodil-d1058f.netlify.app.evil.invalid',
      ]) {
        const preflight = await handler(
          new Request('http://local/ai-import', { method: 'OPTIONS', headers: origin ? { origin } : {} }),
        );
        assert(
          preflight.status === 403 && !preflight.headers.has('Access-Control-Allow-Origin'),
          'Forbidden preflight allowed',
        );
        assert(
          (await call({ action: 'status', jobId }, 'test-jwt', origin)).status === 403,
          'Forbidden origin allowed',
        );
      }
      assert((await call({ action: 'status', jobId }, '')).status === 401, 'Missing JWT allowed');
      invalidToken = true;
      assert((await call({ action: 'status', jobId })).status === 401, 'Invalid JWT allowed');
      invalidToken = false;
      for (const value of ['student', 'guest']) {
        role = value;
        assert((await call({ action: 'process', jobId })).status === 403, 'Nonstaff allowed');
      }
      role = 'owner';
      anonymous = true;
      assert((await call({ action: 'process', jobId })).status === 403, 'Anonymous user allowed');
      anonymous = false;
      assert(
        (await call({ action: 'status', jobId }, 'test-jwt', 'https://evil.invalid')).status === 403,
        'Unknown origin allowed',
      );
      assert((await call({ action: 'status', jobId })).status === 200, 'Owner denied');
      role = 'admin';
      assert((await call({ action: 'start', privacyAccepted: false })).status === 400, 'Privacy bypass');
      assert(
        (await call({ action: 'status', jobId, extra: 'x'.repeat(9000) })).status === 413,
        'Oversized request accepted',
      );
      malformed = true;
      assert((await call({ action: 'process', jobId })).status === 400, 'Malformed PDF accepted');
      malformed = false;
      claimError = true;
      let before = providerCalls;
      assert((await call({ action: 'process', jobId })).status === 429, 'Rate limit ignored');
      assert(providerCalls === before, 'Rate limited call reached provider');
      claimError = false;
      providerStatus = 429;
      let response = await call({ action: 'process', jobId });
      assert(
        response.status === 429 && response.headers.get('Retry-After') === '90',
        'Provider retry hint lost',
      );
      assert(finishes === 0, 'Provider failure saved as success');
      providerStatus = 503;
      assert(
        (await call({ action: 'process', jobId })).status === 503,
        'Provider outage not classified separately',
      );
      providerStatus = 200;
      timedOut = true;
      assert((await call({ action: 'process', jobId })).status === 504, 'Timeout not recoverable');
      timedOut = false;
      finishReason = 'MAX_TOKENS';
      assert((await call({ action: 'process', jobId })).status === 422, 'Truncated response accepted');
      assert(finishes === 0, 'Incomplete batch committed');
      claimLimit = true;
      const exhausted = await call({ action: 'process', jobId });
      assert(
        exhausted.status === 409 && !exhausted.headers.has('Retry-After'),
        'Exhausted batch received countdown',
      );
      assert((await exhausted.json()).retryAfter === 0, 'Retry exhaustion has a delay');
      claimLimit = false;
      finishReason = 'STOP';
      finishFail = true;
      const internal = await call({ action: 'process', jobId });
      assert(internal.status !== 504, 'Persistence failure misclassified as provider timeout');
      finishFail = false;
      finishReason = 'STOP';
      response = await call({ action: 'process', jobId });
      assert(response.status === 200, 'Valid PDF processing failed');
      assert(finishes === 1, 'Successful result not committed');
      before = claims;
      assert((await call({ action: 'process', jobId })).status === 200, 'Completed retry failed');
      assert(claims === before, 'Completed batch processed twice');
      const logs = diagnosticLogs.join('\n');
      for (const forbidden of [
        'PRIVATE_RAW_PROVIDER_RESPONSE',
        'test-only-provider-placeholder',
        'test-jwt',
        'Which?',
      ])
        assert(!logs.includes(forbidden), 'Sensitive diagnostic log');
      for (const expected of [
        'gemini-3.6-flash',
        'RESOURCE_EXHAUSTED',
        'quota_or_capacity',
        'httpStatus',
        'timeout_or_network',
      ])
        assert(logs.includes(expected), 'Diagnostic missing');
    } finally {
      globalThis.fetch = realFetch;
      console.info = originalInfo;
    }
  },
);
