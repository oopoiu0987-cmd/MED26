import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import { PDFDocument } from 'npm:pdf-lib@1.17.1';
import {
  LIMITS,
  importCorsPolicy,
  geminiDiagnostic,
  ImportError,
  record,
  uuid,
  sourcePath,
  pdfHeader,
  plan,
  OUTPUT_SCHEMA,
  prompt,
  validateBatch,
  isStaff,
  type Mode,
} from './core.ts';

const url = Deno.env.get('SUPABASE_URL')!;
const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: {
    fetch: (input, init) =>
      fetch(input, {
        ...init,
        signal: init?.signal
          ? AbortSignal.any([init.signal, AbortSignal.timeout(10000)])
          : AbortSignal.timeout(10000),
      }),
  },
});
const corsPolicy = importCorsPolicy({
  mode: Deno.env.get('AI_IMPORT_DEPLOYMENT_MODE'), supabaseUrl: url,
  stagingRef: Deno.env.get('AI_IMPORT_STAGING_PROJECT_REF'),
  productionRef: Deno.env.get('AI_IMPORT_PRODUCTION_PROJECT_REF'),
  previewOrigins: Deno.env.get('AI_IMPORT_ALLOWED_PREVIEW_ORIGINS'),
});
const allowedOrigins = corsPolicy.origins;
// Use stable Gemini API model names and fall back only when a model is unavailable.
const models = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'];

function dbError(error: { message: string; details?: string; code?: string } | null) {
  if (!error) return;
  if (error.code === 'PGRST202' || error.code === '42703') throw new ImportError('migration_required', 503);
  const known = [
    'forbidden',
    'invalid_source',
    'not_found',
    'not_pending',
    'batch_busy',
    'rate_limit',
    'daily_call_limit',
    'daily_job_limit',
    'request_limit',
    'retry_limit',
    'recovery_limit',
    'recovery_not_needed',
    'job_size_limit',
  ];
  const code = known.find((c) => error.message === c) ?? 'storage_error';
  const terminal = ['retry_limit', 'recovery_limit', 'job_size_limit', 'recovery_not_needed'].includes(code);
  const delay =
    code === 'rate_limit' && /^\d+$/.test(error.details ?? '') ? Math.min(Number(error.details), 3600) : 60;
  throw new ImportError(
    code,
    terminal
      ? code === 'job_size_limit'
        ? 413
        : 409
      : code === 'forbidden'
        ? 403
        : code === 'not_found'
          ? 404
          : code === 'invalid_source'
            ? 400
            : code === 'not_pending'
              ? 409
              : /limit|busy/.test(code)
                ? 429
                : 503,
    terminal ? 0 : /limit|busy/.test(code) ? delay : 0,
  );
}
async function rpc(name: string, args: Record<string, unknown>) {
  const { data, error } = await service.rpc(name, args);
  dbError(error);
  return data;
}
async function getJob(user: string, id: string) {
  const { data, error } = await service
    .from('ai_import_jobs')
    .select('*')
    .eq('id', id)
    .eq('user_id', user)
    .maybeSingle();
  dbError(error);
  if (!data) throw new ImportError('not_found', 404);
  return data;
}
async function status(user: string, id: string) {
  const job = await getJob(user, id);
  const { data, error } = await service
    .from('ai_import_batches')
    .select('batch_index,result,parts,attempts,recoveries,adaptive,not_before,last_error')
    .eq('job_id', id)
    .order('batch_index');
  dbError(error);
  const active = (data ?? []).find((b) => b.batch_index === job.next_batch);
  const results = (data ?? []).flatMap((b) =>
    b.result
      ? [b.result]
      : Object.entries(b.parts ?? {})
          .sort(([a], [b]) => Number(a) - Number(b))
          .map(([, v]) => v as { questions: unknown[]; warnings: unknown[] }),
  );
  return {
    job: {
      id: job.id,
      bankId: job.bank_id,
      bucket: job.bucket,
      path: job.path,
      status: job.status,
      completed: job.next_batch,
      total: job.total_batches,
      pages: job.page_count,
      coveredPages: job.covered_pages,
      mode: job.mode,
      error: job.error_code,
      importedCount: job.imported_count,
      review: job.review,
      retryLimitReached: job.status === 'pending' && (active?.attempts ?? 0) >= 3,
      recoveryAvailable:
        job.status === 'pending' && (active?.attempts ?? 0) >= 3 && (active?.recoveries ?? 0) < 2,
      adaptive: active?.adaptive ?? false,
      completedParts: Object.keys(active?.parts ?? {}).length,
      retryAfter: Math.max(0, Math.ceil((Date.parse(active?.not_before ?? '') - Date.now()) / 1000)) || 0,
    },
    questions: results.flatMap((b) => b.questions),
    warnings: results.flatMap((b) => b.warnings),
  };
}
async function loadPdf(user: string, bank: string, bucket: string, path: string) {
  sourcePath(bucket, path, bank, user);
  await rpc('ai_import_source', { p_user: user, p_bank: bank, p_bucket: bucket, p_path: path });
  const { data, error } = await service.storage.from(bucket).download(path);
  if (error) throw new ImportError('source_unavailable', 503, 60);
  if (!data || data.size > LIMITS.bytes) throw new ImportError('invalid_pdf');
  const bytes = new Uint8Array(await data.arrayBuffer());
  pdfHeader(bytes);
  try {
    const pdf = await PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: true });
    plan(pdf.getPageCount(), 1, 'extract');
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const sha = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    return { pdf, sha };
  } catch (e) {
    if (e instanceof ImportError) throw e;
    throw new ImportError('invalid_pdf');
  }
}
async function boundedJson(
  response: Response,
  max: number,
  source: 'request' | 'provider' = 'request',
): Promise<unknown> {
  if (!response.body) throw new ImportError('invalid_request');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > max) {
        await reader.cancel();
        throw new ImportError('response_size_limit', 413);
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const c of chunks) {
      bytes.set(c, offset);
      offset += c.length;
    }
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch (e) {
    if (e instanceof ImportError) throw e;
    if (source === 'provider' && !(e instanceof SyntaxError))
      throw new ImportError(
        e instanceof Error && e.name === 'TimeoutError' ? 'provider_timeout' : 'provider_network_error',
        e instanceof Error && e.name === 'TimeoutError' ? 504 : 502,
        60,
      );
    throw new ImportError('invalid_json', 422);
  } finally {
    reader.releaseLock();
  }
}
async function process(user: string, id: string, deadline = Date.now() + 125000) {
  const job = await getJob(user, id);
  if (job.status !== 'pending') return await status(user, id);
  const key = Deno.env.get('GEMINI_API_KEY');
  if (!key) throw new ImportError('server_configuration', 503);
  const claim = await rpc('ai_import_claim_v2', { p_user: user, p_job: id });
  let providerSignal: AbortSignal | null = null;
  let stage = 'pdf';
  try {
    const { pdf, sha } = await loadPdf(user, job.bank_id, job.bucket, job.path);
    if (sha !== job.sha256) throw new ImportError('source_changed', 409);
    const start = claim.start;
    const end = claim.end;
    const count = claim.count;
    if (job.mode === 'generate' && count === 0) {
      stage = 'persistence';
      const finished = await rpc('ai_import_finish_v2', {
        p_user: user,
        p_job: id,
        p_lease: claim.lease,
        p_part: claim.part,
        p_result: {
          complete: true,
          questions: [],
          warnings: [
            `No generated question allocated to PDF page ${start}; requested count is preserved across the source range.`,
          ],
        },
      });
      if (!finished) throw new ImportError('lease_lost', 409);
      return await status(user, id);
    }
    const slice = await PDFDocument.create();
    // One lookahead page avoids losing questions spanning adjacent ranges.
    const indices = Array.from(
      { length: Math.min(end + 1, job.page_count) - start + 1 },
      (_, i) => start - 1 + i,
    );
    const keys: number[] = job.key_pages ?? [];
    indices.push(...keys.map((p) => p - 1));
    for (const page of await slice.copyPages(pdf, indices)) slice.addPage(page);
    const bytes = await slice.save();
    if (bytes.length > 8 * 1024 * 1024) throw new ImportError('batch_size_limit', 413);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192)
      binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    const timeoutMs = Math.min(65000, deadline - Date.now() - 35000);
    if (timeoutMs < 5000) throw new ImportError('request_budget_exhausted', 504, 60);
    providerSignal = AbortSignal.timeout(timeoutMs);
    stage = 'provider';
    let model = models[0];
    let response: Response | null = null;
    for (const candidate of models) {
      model = candidate;
      response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          signal: providerSignal,
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: prompt(job.mode, start, end, count, keys) }] },
            contents: [
              { role: 'user', parts: [{ inlineData: { mimeType: 'application/pdf', data: btoa(binary) } }] },
            ],
            generationConfig: {
              temperature: 0.1,
              maxOutputTokens: 16000,
              responseMimeType: 'application/json',
              responseJsonSchema: OUTPUT_SCHEMA,
            },
          }),
        },
      ).catch((e: unknown) => {
        console.info(JSON.stringify(geminiDiagnostic(null, model, null)));
        const timedOut = providerSignal?.aborted || (e instanceof Error && e.name === 'TimeoutError');
        throw new ImportError(
          timedOut ? 'provider_timeout' : 'provider_network_error',
          timedOut ? 504 : 502,
          60,
        );
      });
      if (response.ok || response.status === 429) break;
      if (response.status !== 404 && response.status !== 500 && response.status !== 502 && response.status !== 503) break;
    }
    if (!response) throw new ImportError('provider_unavailable', 503, 60);
    let providerError: unknown = null;
    if (!response.ok) {
      try {
        providerError = await boundedJson(response, 65536, 'provider');
      } catch {
        /* Never log raw response/errors. */
      }
    }
    console.info(JSON.stringify(geminiDiagnostic(response.status, model, providerError)));
    if (response.status === 429 || response.status >= 500) {
      const seconds = Number(response.headers.get('retry-after'));
      await response.body?.cancel().catch(() => {});
      throw new ImportError(
        response.status === 429 ? 'provider_rate_limited' : 'provider_unavailable',
        response.status === 429 ? 429 : 503,
        Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 3600) : 60,
      );
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new ImportError('provider_rejected', 502);
    }
    const raw = await boundedJson(response, 1024 * 1024, 'provider');
    if (!record(raw) || !Array.isArray(raw.candidates) || raw.candidates.length !== 1)
      throw new ImportError('incomplete_output', 422);
    const candidate = raw.candidates[0];
    if (
      !record(candidate) ||
      candidate.finishReason !== 'STOP' ||
      !record(candidate.content) ||
      !Array.isArray(candidate.content.parts)
    )
      throw new ImportError('incomplete_output', 422);
    const parts = candidate.content.parts.filter((p: unknown) => record(p) && p.thought !== true);
    if (parts.length !== 1 || typeof parts[0].text !== 'string')
      throw new ImportError('incomplete_output', 422);
    let parsed: unknown;
    try {
      parsed = JSON.parse(parts[0].text);
    } catch {
      throw new ImportError('invalid_output', 422);
    }
    stage = 'validation';
    const result = validateBatch(parsed, start, end, job.mode as Mode, count);
    stage = 'persistence';
    const finished = await rpc('ai_import_finish_v2', {
      p_user: user,
      p_job: id,
      p_lease: claim.lease,
      p_result: result,
      p_part: claim.part,
    });
    if (!finished) throw new ImportError('lease_lost', 409);
  } catch (e) {
    const error =
      stage === 'persistence' && e instanceof ImportError && e.code === 'storage_error'
        ? new ImportError('persistence_error', 503, 60)
        : stage === 'provider' && providerSignal?.aborted
          ? new ImportError('provider_timeout', 504, 60)
          : e instanceof ImportError
            ? e
            : new ImportError(
                stage === 'persistence' ? 'persistence_error' : 'internal_processing_error',
                500,
              );
    console.info(JSON.stringify({ event: 'ai_import_failure', stage, code: error.code }));
    await rpc('ai_import_finish_v2', {
      p_user: user,
      p_job: id,
      p_lease: claim.lease,
      p_result: null,
      p_error: error.code,
      p_part: claim.part,
      p_retry_after: error.retryAfter,
    }).catch(() => {
      /* Preserve the original failure; the lease fences uncertain commits. */
    });
    throw error;
  }
  return await status(user, id);
}

export async function handler(req: Request): Promise<Response> {
  const deadline = Date.now() + 125000;
  const origin = req.headers.get('origin');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Expose-Headers': 'Retry-After',
  };
  if (origin && allowedOrigins.some((allowed) => allowed === origin))
    headers['Access-Control-Allow-Origin'] = origin;
  const reply = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code, headers });
  if (!corsPolicy.valid) return reply({ error: 'staging_configuration_invalid' }, 503);
  if (!origin || !allowedOrigins.some((allowed) => allowed === origin))
    return reply({ error: 'origin_forbidden' }, 403);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405);
  try {
    const auth = req.headers.get('authorization') ?? '';
    if (!/^Bearer \S+$/.test(auth)) throw new ImportError('unauthorized', 401);
    const { data, error } = await service.auth.getUser(auth.slice(7));
    if (error || !data.user) throw new ImportError('unauthorized', 401);
    const user = data.user;
    const { data: profile, error: roleError } = await service
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();
    if (roleError || !isStaff(profile?.role, user.is_anonymous === true))
      throw new ImportError('forbidden', 403);
    if (!req.headers.get('content-type')?.startsWith('application/json'))
      throw new ImportError('invalid_request');
    const body = await boundedJson(new Response(req.body), 8192);
    if (!record(body)) throw new ImportError('invalid_request');
    await rpc('ai_import_guard', { p_user: user.id, p_start: body.action === 'start' });
    if (body.action === 'start') {
      if (
        body.privacyAccepted !== true ||
        !['extract', 'generate'].includes(String(body.mode)) ||
        typeof body.count !== 'number' ||
        !Number.isInteger(body.count) ||
        body.count < 1 ||
        body.count > 20
      )
        throw new ImportError('invalid_request');
      const bank = uuid(body.bankId);
      const bucket = String(body.bucket);
      const path = sourcePath(bucket, body.path, bank, user.id);
      const { pdf, sha } = await loadPdf(user.id, bank, bucket, path);
      const keys = body.keyPages ?? [];
      if (
        !Array.isArray(keys) ||
        keys.length > 2 ||
        keys.some((k) => !Number.isInteger(k) || k < 1 || k > pdf.getPageCount())
      )
        throw new ImportError('invalid_request');
      const mode = body.mode as Mode;
      const count = mode === 'extract' ? 1 : body.count;
      const pages = pdf.getPageCount();
      const p = plan(pages, count, mode);
      const id = await rpc('ai_import_create', {
        p_user: user.id,
        p_bank: bank,
        p_bucket: bucket,
        p_path: path,
        p_sha: sha,
        p_mode: mode,
        p_count: count,
        p_pages: pages,
        p_covered: p.covered,
        p_batches: p.batches,
        p_keys: [...new Set(keys)].sort((a, b) => a - b),
      });
      const canonical = await getJob(user.id, id);
      if (bucket === 'ai-import-pdfs' && canonical.path !== path)
        await service.storage.from(bucket).remove([path]);
      return reply(await status(user.id, id));
    }
    if (body.action === 'list') {
      const { data, error } = await service
        .from('ai_import_jobs')
        .select('id,status,created_at')
        .eq('user_id', user.id)
        .eq('bank_id', uuid(body.bankId))
        .neq('status', 'cancelled')
        .order('created_at', { ascending: false })
        .limit(10);
      dbError(error);
      return reply({ jobs: data });
    }
    const id = uuid(body.jobId);
    if (body.action === 'status') return reply(await status(user.id, id));
    if (body.action === 'process') return reply(await process(user.id, id, deadline));
    if (body.action === 'recover') {
      await rpc('ai_import_recover', { p_user: user.id, p_job: id });
      return reply(await status(user.id, id));
    }
    if (body.action === 'cancel') {
      await getJob(user.id, id);
      const { error } = await service
        .from('ai_import_jobs')
        .update({ status: 'cancelled', lease: null, lease_until: null })
        .eq('id', id)
        .eq('user_id', user.id)
        .neq('status', 'imported');
      dbError(error);
      return reply(await status(user.id, id));
    }
    throw new ImportError('invalid_request');
  } catch (e) {
    // Intentionally never log exceptions: provider/SDK errors may embed private data.
    const error = e instanceof ImportError ? e : new ImportError('internal_error', 500);
    if (error.retryAfter) headers['Retry-After'] = String(error.retryAfter);
    return reply({ error: error.code, retryAfter: error.retryAfter }, error.status);
  }
}
