import { createClient } from 'npm:@supabase/supabase-js@2.118.0';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const geminiKey = Deno.env.get('GEMINI_API_KEY');
const service = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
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
    if (!/^Bearer\s+\S+$/.test(auth)) return fail('unauthorized', 401, origin);
    const { data: authData, error: authError } = await service.auth.getUser(auth.slice(7));
    if (authError || !authData.user || authData.user.is_anonymous) return fail('unauthorized', 401, origin);
    const body = await req.json();
    const questionId = typeof body.questionId === 'string' ? body.questionId : '';
    const mode = typeof body.mode === 'string' ? body.mode : 'explain_correct';
    const followup = typeof body.followup === 'string' ? body.followup.trim().slice(0, 1200) : '';
    if (!/^[0-9a-f-]{36}$/i.test(questionId) || !modes.has(mode)) return fail('invalid_request', 400, origin);
    if (!geminiKey) return fail('provider_unavailable', 503, origin);
    const { data: question, error: questionError } = await service.from('questions').select('id,bank_id,body,choices,correct_index,explanation').eq('id', questionId).maybeSingle();
    if (questionError || !question) return fail('not_found', 404, origin);
    const { data: bank } = await service.from('question_banks').select('lesson_id,is_published').eq('id', question.bank_id).maybeSingle();
    if (!bank?.is_published) return fail('not_found', 404, origin);
    const { data: lesson } = await service.from('lessons').select('subject_id,is_published').eq('id', bank.lesson_id).maybeSingle();
    if (!lesson?.is_published) return fail('not_found', 404, origin);
    const { data: subject } = await service.from('subjects').select('is_published').eq('id', lesson.subject_id).maybeSingle();
    if (!subject?.is_published) return fail('not_found', 404, origin);
    const intent = mode === 'hint' ? 'أعط تلميحاً تدريجياً ولا تكشف الإجابة الصحيحة مباشرة.' : mode === 'why_choices' ? 'اشرح سبب صحة الخيار الصحيح وسبب خطأ كل خيار آخر، بمقارنة تعليمية.' : mode === 'simplify' ? 'بسّط الفكرة في نقاط قصيرة، ثم اذكر سبب الإجابة الصحيحة.' : 'اشرح سبب صحة الإجابة الصحيحة واربِطها بالمعلومة الطبية الأساسية.';
    const prompt = `أنت مدرس طب مساعد داخل منصة MED26. أجب بالعربية مع إبقاء المصطلحات الطبية English بين قوسين عند الحاجة. ${intent}\n\nالسؤال:\n${question.body}\n\nالخيارات:\n${(question.choices as string[]).map((choice, i) => `${i + 1}. ${choice}`).join('\n')}\n\nالإجابة الصحيحة المحفوظة في قاعدة البيانات: الخيار رقم ${Number(question.correct_index) + 1}.\nالشرح الأصلي إن وجد:\n${question.explanation || 'لا يوجد شرح أصلي.'}\n\n${followup ? `طلب الطالب الإضافي: ${followup}` : ''}\nلا تخترع معلومات غير لازمة، ولا تقل إنك طبيب، ووجّه الطالب لفهم المفهوم لا للحفظ فقط.`;
    const payload = { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0.25, maxOutputTokens: 1200 } };
    let response: Response | null = null;
    for (const model of ['gemini-3.6-flash', 'gemini-2.5-flash']) {
      response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(25000), body: JSON.stringify(payload) });
      if (response.ok || response.status === 429) break;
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
