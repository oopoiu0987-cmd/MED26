import { createClient } from 'npm:@supabase/supabase-js@2.118.0';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
const geminiKey = Deno.env.get('GEMINI_API_KEY');
const allowedOrigins = new Set(['https://oopoiu0987-cmd.github.io', 'https://poetic-daffodil-d1058f.netlify.app']);
const jsonHeaders = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin' };
const modes = new Set(['explain_correct', 'why_choices', 'hint', 'simplify']);
function reply(body: unknown, status = 200, origin?: string) { const headers = new Headers(jsonHeaders); if (origin && allowedOrigins.has(origin)) headers.set('Access-Control-Allow-Origin', origin); headers.set('Access-Control-Allow-Headers', 'authorization, apikey, content-type, x-client-info'); headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS'); return new Response(JSON.stringify(body), { status, headers }); }
function fail(error: string, status: number, origin?: string) { return reply({ error }, status, origin); }
Deno.serve(async (req) => {
  const origin = req.headers.get('origin') ?? '';
  if (!allowedOrigins.has(origin)) return fail('origin_forbidden', 403);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...jsonHeaders, 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' } });
  if (req.method !== 'POST') return fail('method_not_allowed', 405, origin);
  try {
    const auth = req.headers.get('authorization') ?? '';
    if (!/^Bearer\s+\S+$/.test(auth) || !anonKey) return fail('unauthorized', 401, origin);
    const userClient = createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: auth } } });
    const { data: authData, error: authError } = await userClient.auth.getUser();
    if (authError || !authData.user || authData.user.is_anonymous) return fail('unauthorized', 401, origin);
    const body = await req.json();
    const questionId = typeof body.questionId === 'string' ? body.questionId : '';
    const mode = typeof body.mode === 'string' ? body.mode : 'explain_correct';
    const followup = typeof body.followup === 'string' ? body.followup.trim().slice(0, 1200) : '';
    if (!/^[0-9a-f-]{36}$/i.test(questionId) || !modes.has(mode)) return fail('invalid_request', 400, origin);
    if (!geminiKey) { console.info(JSON.stringify({ event: 'ai_explain_failure', stage: 'config', code: 'missing_key' })); return fail('provider_unavailable', 503, origin); }
    const { data: rawQuestion, error: questionError } = await userClient.rpc('get_ai_question_context', { p_question: questionId });
    const question = Array.isArray(rawQuestion) ? rawQuestion[0] : rawQuestion;
    if (questionError || !question || typeof question.body !== 'string' || !Array.isArray(question.choices)) { console.info(JSON.stringify({ event: 'ai_explain_failure', stage: 'rpc', code: questionError?.code ?? 'empty_context' })); return fail('not_found', 404, origin); }
    const intent = mode === 'hint' ? 'أعط تلميحاً تدريجياً ولا تكشف الإجابة الصحيحة مباشرة.' : mode === 'why_choices' ? 'اشرح سبب صحة الخيار الصحيح وسبب خطأ كل خيار آخر، بمقارنة تعليمية.' : mode === 'simplify' ? 'بسّط الفكرة في نقاط قصيرة، ثم اذكر سبب الإجابة الصحيحة.' : 'اشرح سبب صحة الإجابة الصحيحة واربِطها بالمعلومة الطبية الأساسية.';
    const prompt = `أنت مدرس طب مساعد داخل منصة MED26. أجب بالعربية مع إبقاء المصطلحات الطبية English بين قوسين عند الحاجة. ${intent}\n\nالسؤال:\n${question.body}\n\nالخيارات:\n${(question.choices as string[]).map((choice, i) => `${i + 1}. ${choice}`).join('\n')}\n\nالإجابة الصحيحة المحفوظة في قاعدة البيانات: الخيار رقم ${Number(question.correct_index) + 1}.\nالشرح الأصلي إن وجد:\n${question.explanation || 'لا يوجد شرح أصلي.'}\n\n${followup ? `طلب الطالب الإضافي: ${followup}` : ''}\nلا تخترع معلومات غير لازمة، ولا تقل إنك طبيب، ووجّه الطالب لفهم المفهوم لا للحفظ فقط.`;
    const payload = { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0.25, maxOutputTokens: 1200 } };
    let response: Response | null = null;
    const models = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'];
    for (const model of models) {
      response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey }, signal: AbortSignal.timeout(15000), body: JSON.stringify(payload) });
      console.info(JSON.stringify({ event: 'ai_explain_provider', model, status: response.status }));
      if (response.ok || response.status === 429) break;
      if (response.status !== 400 && response.status !== 404 && response.status !== 500 && response.status !== 502 && response.status !== 503) break;
    }
    if (!response || response.status === 429) return fail('rate_limit', 429, origin);
    if (!response.ok) return fail('provider_unavailable', 503, origin);
    const result = await response.json();
    const answer = result?.candidates?.[0]?.content?.parts?.find((part: { text?: unknown }) => typeof part.text === 'string')?.text;
    if (typeof answer !== 'string' || !answer.trim()) return fail('provider_unavailable', 503, origin);
    return reply({ answer: answer.trim() }, 200, origin);
  } catch (error) {
    return fail(error instanceof DOMException && error.name === 'TimeoutError' ? 'provider_unavailable' : 'internal_error', 503, origin);
  }
});
