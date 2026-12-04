// Runtime-independent provider contracts. No secrets or source text in diagnostics.
export interface GeminiModel { name: string; outputTokenLimit?: number }
export class ProviderError extends Error {
  code: string;
  status: number;
  retryAfter: number;
  constructor(code: string, status = 503, retryAfter = 0) {
    super(code); this.code = code; this.status = status; this.retryAfter = retryAfter;
  }
}
const modelName = /^models\/(gemini-(\d+(?:\.\d+)?)-flash(?:-lite)?(?:-(?:\d{3}|latest|preview(?:-\d{2}-\d{2})?))?)$/;
export function selectModels(value: unknown): GeminiModel[] {
  if (!value || typeof value !== 'object' || !Array.isArray((value as { models?: unknown }).models))
    throw new ProviderError('provider_invalid_response');
  const models = (value as { models: unknown[] }).models.flatMap((item): GeminiModel[] => {
    if (!item || typeof item !== 'object') return [];
    const m = item as { name?: unknown; supportedGenerationMethods?: unknown; outputTokenLimit?: unknown };
    if (typeof m.name !== 'string' || !modelName.test(m.name) ||
      !Array.isArray(m.supportedGenerationMethods) || !m.supportedGenerationMethods.includes('generateContent')) return [];
    return [{ name: m.name.slice(7), ...(typeof m.outputTokenLimit === 'number' && m.outputTokenLimit > 0
      ? { outputTokenLimit: Math.floor(m.outputTokenLimit) } : {}) }];
  });
  return [...new Map(models.map(m => [m.name, m])).values()].sort((a, b) => {
    const unstable = (name: string) => /preview|latest/.test(name) ? 1 : 0;
    // The catalog can expose newer Flash models before the API accepts the
    // thinking configuration used by this function. Prefer stable 2.5 Flash.
    const stable = (name: string) => name === 'gemini-2.5-flash' ? 0 :
      name === 'gemini-2.5-flash-lite' ? 1 : 2;
    return stable(a.name) - stable(b.name) || unstable(a.name) - unstable(b.name) ||
      Number(b.name.match(/^gemini-([\d.]+)/)?.[1]) - Number(a.name.match(/^gemini-([\d.]+)/)?.[1]) ||
      Number(b.name.includes('-lite')) - Number(a.name.includes('-lite')) || a.name.localeCompare(b.name);
  }).slice(0, 3);
}
export function generationConfig(model: GeminiModel, maxOutputTokens: number) {
  return {
    maxOutputTokens: Math.min(maxOutputTokens, model.outputTokenLimit ?? maxOutputTokens),
    // Thinking shares the output budget. Use the cheapest supported setting for Flash.
    ...(model.name.startsWith('gemini-2.5-') ? { thinkingConfig: { thinkingBudget: 0 } } :
      Number(model.name.match(/^gemini-([\d.]+)/)?.[1]) >= 3 ? { thinkingConfig: { thinkingLevel: 'minimal' } } : {}),
  };
}
export function providerDiagnostic(status: number | null, model: string, payload: unknown) {
  const known = new Set(['INVALID_ARGUMENT', 'UNAUTHENTICATED', 'PERMISSION_DENIED', 'NOT_FOUND',
    'RESOURCE_EXHAUSTED', 'DEADLINE_EXCEEDED', 'INTERNAL', 'UNAVAILABLE', 'CANCELLED']);
  const error = payload && typeof payload === 'object' ? (payload as { error?: unknown }).error : null;
  const code = error && typeof error === 'object' ? (error as { status?: unknown }).status : null;
  const names: Record<string, string> = { RESOURCE_EXHAUSTED: 'quota_or_capacity', DEADLINE_EXCEEDED: 'timeout',
    INVALID_ARGUMENT: 'invalid_request', UNAUTHENTICATED: 'authentication_failed', PERMISSION_DENIED: 'permission_denied',
    NOT_FOUND: 'model_not_found', INTERNAL: 'provider_internal', UNAVAILABLE: 'provider_unavailable', CANCELLED: 'cancelled' };
  const providerStatus = typeof code === 'string' && known.has(code) ? code : status === 200 ? 'OK' : 'UNKNOWN';
  return { event: 'gemini_request', httpStatus: status,
    model: modelName.test(`models/${model}`) ? model : model === 'catalog' ? 'catalog' : 'unknown',
    providerStatus, reason: names[providerStatus] ?? (status === 200 ? 'none' : status === null ? 'timeout_or_network' : 'unclassified_provider_error') };
}
export async function boundedProviderJson(response: Response, max = 1024 * 1024): Promise<unknown> {
  if (!response.body) throw new ProviderError('provider_invalid_response');
  const reader = response.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.length;
      if (size > max) { await reader.cancel(); throw new ProviderError('provider_invalid_response'); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch (e) {
    if (e instanceof ProviderError) throw e;
    throw new ProviderError(e instanceof Error && e.name === 'TimeoutError' ? 'provider_timeout' :
      e instanceof SyntaxError ? 'provider_invalid_response' : 'provider_network_error');
  } finally { reader.releaseLock(); }
}
let cache: { key: string; expires: number; models: GeminiModel[] } | null = null;
let pending: { key: string; request: Promise<GeminiModel[]> } | null = null;
export function clearModelCache() { cache = null; }
export async function discoverModels(key: string): Promise<GeminiModel[]> {
  if (cache?.key === key && cache.expires > Date.now()) return cache.models;
  if (pending?.key === key) return pending.request;
  const request = (async () => {
    const signal = AbortSignal.timeout(8000); const all: unknown[] = []; let token = '';
    for (let page = 0; page < 3; page++) {
      const url = new URL('https://generativelanguage.googleapis.com/v1beta/models');
      url.searchParams.set('pageSize', '200'); if (token) url.searchParams.set('pageToken', token);
      let response: Response;
      try { response = await fetch(url, { headers: { 'x-goog-api-key': key }, signal }); }
      catch { throw new ProviderError(signal.aborted ? 'provider_timeout' : 'provider_network_error'); }
      const raw = await boundedProviderJson(response);
      console.info(JSON.stringify(providerDiagnostic(response.status, 'catalog', raw)));
      if (!response.ok) throw new ProviderError(response.status === 429 ? 'provider_rate_limited' :
        [400, 401, 403].includes(response.status) ? 'provider_rejected' : 'provider_unavailable',
        response.status === 429 ? 429 : 503, 60);
      if (!raw || typeof raw !== 'object' || !Array.isArray((raw as { models?: unknown }).models))
        throw new ProviderError('provider_invalid_response');
      all.push(...(raw as { models: unknown[] }).models);
      const next = (raw as { nextPageToken?: unknown }).nextPageToken;
      if (typeof next !== 'string' || !next) break;
      if (next.length > 2048) throw new ProviderError('provider_invalid_response');
      token = next;
    }
    const models = selectModels({ models: all });
    if (!models.length) throw new ProviderError('model_unavailable');
    console.info(JSON.stringify({ event: 'gemini_model_catalog', selected: models.map(m => m.name) }));
    cache = { key, models, expires: Date.now() + 10 * 60 * 1000 };
    return models;
  })();
  pending = { key, request };
  try { return await request; } finally { if (pending?.request === request) pending = null; }
}
export function finalText(raw: unknown): string {
  const value = raw as { candidates?: Array<{ finishReason?: unknown; content?: { parts?: Array<{ text?: unknown; thought?: unknown }> } }> } | null;
  const candidate = value?.candidates?.[0];
  if (!Array.isArray(value?.candidates) || value.candidates.length !== 1 || candidate?.finishReason !== 'STOP' ||
    !Array.isArray(candidate.content?.parts)) throw new ProviderError('incomplete_output', 422);
  const answer = candidate.content.parts.filter(p => p && p.thought !== true && typeof p.text === 'string')
    .map(p => p.text as string).join('').trim();
  if (!answer) throw new ProviderError('incomplete_output', 422);
  return answer;
}
