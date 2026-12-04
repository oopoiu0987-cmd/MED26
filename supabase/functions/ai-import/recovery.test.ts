import { PDFDocument } from 'npm:pdf-lib@1.17.1';
Deno.env.set('SUPABASE_URL', 'https://supabase.invalid');
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'test-only-service-placeholder');
Deno.env.set('GEMINI_API_KEY', 'test-only-provider-placeholder');
const { handler } = await import('./handler.ts');
const user = '00000000-0000-0000-0000-000000000001',
  bank = '00000000-0000-0000-0000-000000000010',
  id = '00000000-0000-0000-0000-000000000020';
function check(v: unknown, message: string) {
  if (!v) throw new Error(message);
}
Deno.test(
  'six-page PDF timeout switches to durable single-page results and never commits a partial batch',
  async () => {
    const pdf = await PDFDocument.create();
    for (let i = 0; i < 6; i++) pdf.addPage();
    const bytes = new Uint8Array(await pdf.save());
    const sha = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('');
    const realFetch = globalThis.fetch;
    const realInfo = console.info;
    console.info = () => {};
    let adaptive = false,
      completed = 0,
      providerCalls = 0,
      currentPage = 1;
    const parts: Record<string, unknown> = {};
    let result: unknown = null;
    const json = (v: unknown, status = 200) =>
      new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = input instanceof Request ? input : new Request(input, init);
      const path = new URL(req.url).pathname;
      if (path === '/auth/v1/user') return json({ id: user, aud: 'authenticated', role: 'authenticated' });
      if (path === '/rest/v1/profiles') return json({ role: 'admin' });
      if (path.includes('/rpc/ai_import_guard') || path.includes('/rpc/ai_import_source')) return json(null);
      if (path === '/rest/v1/ai_import_jobs')
        return json({
          id,
          bank_id: bank,
          status: 'pending',
          bucket: 'question-pdfs',
          path: `${bank}/source.pdf`,
          sha256: sha,
          mode: 'extract',
          requested_count: 1,
          page_count: 6,
          covered_pages: 6,
          total_batches: 3,
          next_batch: completed,
          key_pages: [],
        });
      if (path === '/rest/v1/ai_import_batches')
        return json([{ batch_index: 0, result, parts, adaptive, attempts: 0, recoveries: 0 }]);
      if (path.includes('/storage/v1/object/')) return new Response(bytes);
      if (path.includes('/rpc/ai_import_claim_v2')) {
        currentPage = Object.keys(parts).length + 1;
        return json({
          index: 0,
          lease: id,
          part: currentPage - 1,
          start: currentPage,
          end: adaptive ? currentPage : 2,
          count: 1,
          adaptive,
        });
      }
      if (path.includes('/rpc/ai_import_finish_v2')) {
        const b = await req.json();
        if (b.p_error) {
          check(b.p_error === 'provider_timeout', 'Wrong timeout classification');
          adaptive = true;
          return json(true);
        }
        check(!parts[b.p_part], 'Duplicate checkpoint');
        parts[b.p_part] = b.p_result;
        if (Object.keys(parts).length === 2) {
          completed = 1;
          result = {
            complete: true,
            questions: Object.values(parts).flatMap((p) => (p as { questions: unknown[] }).questions),
            warnings: [],
          };
        }
        return json(true);
      }
      if (path === '/v1beta/models') return json({ models: [
        { name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent'] },
      ] });
      if (req.url.startsWith('https://generativelanguage.googleapis.com/')) {
        providerCalls++;
        if (providerCalls === 1) throw new DOMException('simulated delay', 'TimeoutError');
        const payload = await req.json();
        const inline = payload.contents[0].parts[0].inlineData.data;
        const sliced = await PDFDocument.load(Uint8Array.from(atob(inline), (c) => c.charCodeAt(0)));
        check(sliced.getPageCount() === 2, 'Adaptive PDF should contain one target and one lookahead page');
        check(
          payload.systemInstruction.parts[0].text.includes(`pages ${currentPage}-${currentPage}`),
          'Target page scope missing',
        );
        return json({
          candidates: [
            {
              finishReason: 'STOP',
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      complete: true,
                      questions: [
                        {
                          body: `Original question ${currentPage}`,
                          choices: ['A', 'B'],
                          correctIndex: 0,
                          explanation: 'شرح عربي مع English terminology.',
                          distractors: ['صحيح وفق المصدر', 'غير صحيح وفق المصدر'],
                          highYield: 'نقطة — High-Yield',
                          sourcePage: currentPage,
                          warning: '',
                          imageDependent: false,
                          answerEvidence: `Q${currentPage}: A`,
                        },
                      ],
                      warnings: [],
                    }),
                  },
                ],
              },
            },
          ],
        });
      }
      throw new Error('Unexpected local mock route');
    };
    const call = () =>
      handler(
        new Request('http://local', {
          method: 'POST',
          headers: {
            origin: 'https://poetic-daffodil-d1058f.netlify.app',
            authorization: 'Bearer test-jwt',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ action: 'process', jobId: id }),
        }),
      );
    try {
      const timeout = await call();
      check(timeout.status === 504, 'Timeout was accepted');
      check((await timeout.json()).error === 'provider_timeout', 'Timeout code mismatch');
      check(Object.keys(parts).length === 0, 'Failed response saved');
      const first = await call();
      check(first.status === 200, 'First page failed');
      const partial = await first.json();
      check(
        partial.job.completed === 0 && partial.questions.length === 1 && partial.job.completedParts === 1,
        'Partial progress lost',
      );
      const second = await call();
      check(second.status === 200, 'Second page failed');
      const next = await second.json();
      check(
        next.job.completed === 1 && next.questions.length === 2,
        'Logical batch did not aggregate exactly once',
      );
      check(
        next.questions[0].sourcePage === 1 && next.questions[1].sourcePage === 2,
        'Question order changed',
      );
      check(providerCalls === 3, 'Unexpected provider retries');
    } finally {
      globalThis.fetch = realFetch;
      console.info = realInfo;
    }
  },
);
