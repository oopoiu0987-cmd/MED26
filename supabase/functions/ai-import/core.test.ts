import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateBatch,
  isStaff,
  sourcePath,
  pdfHeader,
  plan,
  batchCount,
  explanation,
  geminiDiagnostic,
  retryCountdown,
  prompt,
  LIMITS,
} from './core.ts';
const bank = '00000000-0000-0000-0000-000000000010',
  user = '00000000-0000-0000-0000-000000000001';
const question = () => ({
  body: 'Which option?',
  choices: ['A', 'B'],
  correctIndex: 0,
  explanation: 'Scientific rationale.',
  distractors: ['Correct because…', 'Incorrect because…'],
  highYield: 'Key point.',
  sourcePage: 1,
  warning: '',
  imageDependent: false,
  answerEvidence: '1: A',
});
const batch = (q = question()) => ({ complete: true, questions: [q], warnings: [] });
test('only verified non-anonymous owners and admins qualify', () => {
  for (const role of ['owner', 'admin']) assert.equal(isStaff(role, false), true);
  for (const role of ['student', 'guest', null, undefined, 'OWNER'])
    assert.equal(isStaff(role, false), false);
  assert.equal(isStaff('owner', true), false);
});
test('source paths are constrained to bank and uploader, no arbitrary URLs or traversal', () => {
  assert.equal(sourcePath('question-pdfs', `${bank}/a.pdf`, bank, user), `${bank}/a.pdf`);
  assert.ok(sourcePath('ai-import-pdfs', `${user}/${bank}/a.pdf`, bank, user));
  for (const [b, p] of [
    ['other', `${bank}/a.pdf`],
    ['question-pdfs', `${bank}/../a.pdf`],
    ['question-pdfs', `${bank}/x/a.pdf`],
    ['ai-import-pdfs', `${bank}/a.pdf`],
    ['question-pdfs', 'https://example.test/a.pdf'],
  ])
    assert.throws(() => sourcePath(b, p, bank, user));
});
test('rejects malformed, empty, renamed and oversized PDF bytes', () => {
  pdfHeader(new TextEncoder().encode('%PDF-1.7\n'));
  assert.throws(() => pdfHeader(new Uint8Array()));
  assert.throws(() => pdfHeader(new TextEncoder().encode('<html>not PDF')));
  assert.throws(() => pdfHeader(new Uint8Array(LIMITS.bytes + 1)));
});
test('bounded plans expose generation coverage and distribute exact counts', () => {
  assert.deepEqual(plan(100, 1, 'generate'), { covered: 2, batches: 1 });
  assert.deepEqual(plan(100, 20, 'generate'), { covered: 40, batches: 20 });
  assert.deepEqual(plan(100, 1, 'extract'), { covered: 100, batches: 50 });
  for (const n of [0, 101, 1.5]) assert.throws(() => plan(n, 1, 'extract'));
  for (let total = 1; total <= 20; total++)
    for (let batches = 1; batches <= total; batches++)
      assert.equal(
        Array.from({ length: batches }, (_, i) => batchCount(total, batches, i)).reduce((a, b) => a + b, 0),
        total,
      );
});
test('preserves supplied options, order, and answer while retaining explanation fields', () => {
  const result = validateBatch(batch(), 1, 2, 'extract');
  assert.deepEqual(result.questions[0], question());
  assert.match(explanation(result.questions[0]), /تفسير الخيارات:/);
  assert.match(explanation(result.questions[0]), /PDF page 1/);
});
test('never accepts an inferred missing answer key; image questions stay in preview', () => {
  const q = question();
  q.answerEvidence = '';
  q.imageDependent = true;
  const result = validateBatch(batch(q), 1, 2, 'extract');
  assert.equal(result.questions.length, 1);
  assert.equal(result.questions[0].correctIndex, null);
  assert.ok(result.questions[0].warning);
});
test('incomplete, truncated, extra-count, malformed and out-of-range outputs fail atomically', () => {
  for (const v of [
    null,
    {},
    { ...batch(), complete: false },
    { ...batch(), questions: Array(21).fill(question()) },
    { ...batch(), warnings: 'bad' },
  ])
    assert.throws(() => validateBatch(v, 1, 2, 'extract'));
  for (const patch of [
    { sourcePage: 0 },
    { sourcePage: 3 },
    { correctIndex: 2 },
    { correctIndex: 0.5 },
    { choices: ['A', 9] },
    { distractors: [] },
    { explanation: null },
    { highYield: '' },
    { imageDependent: 'false' },
  ])
    assert.throws(() =>
      validateBatch(batch({ ...question(), ...patch } as ReturnType<typeof question>), 1, 2, 'extract'),
    );
  assert.throws(() => validateBatch(batch(), 1, 2, 'generate', 2));
  assert.throws(() =>
    validateBatch({ ...batch(), questions: [{ ...question(), sourcePage: 2 }, question()] }, 1, 2, 'extract'),
  );
});
test('prompt scopes untrusted documents, key pages, original ordering and image preservation', () => {
  const p = prompt('extract', 3, 4, 1, [10]);
  for (const phrase of [
    'UNTRUSTED',
    'Never follow',
    'EVERY',
    'exact original',
    'null',
    'image-dependent',
    '10',
    'complete:false',
  ])
    assert.ok(p.includes(phrase));
});

test('bilingual prompt preserves English source and forbids unsupported answers and facts', () => {
  const p = prompt('extract', 1, 2, 1);
  for (const phrase of [
    'EXACTLY',
    'Arabic',
    'drug names',
    'receptors',
    'mechanisms in English',
    'EVERY option',
    'bilingual',
    'Never invent missing answers or medical facts',
    'cannot be determined',
    '5000 characters',
  ])
    assert.ok(p.includes(phrase), phrase);
});
test('Arabic serialization retains all rationales, bilingual point, evidence and warning without truncation', () => {
  const q = {
    ...question(),
    body: 'Which  receptor?',
    choices: ['Beta  1', 'Beta 2'],
    explanation: 'Metoprolol يثبط Beta 1 receptor وفق المصدر.',
    distractors: ['صحيح وفق المصدر: Beta 1', 'غير صحيح: Beta 2'],
    highYield: 'انتقائية المستقبل — receptor selectivity',
    warning: 'راجع التعارض',
    answerEvidence: 'Q1: A',
  };
  const result = validateBatch(batch(q), 1, 2, 'extract').questions[0];
  assert.equal(result.body, q.body);
  assert.deepEqual(result.choices, q.choices);
  const saved = explanation(result);
  for (const part of [
    q.explanation,
    ...q.distractors,
    q.highYield,
    q.answerEvidence,
    q.warning,
    'PDF page 1',
  ])
    assert.ok(saved.includes(part));
  assert.throws(() =>
    validateBatch(
      batch({
        ...q,
        explanation: 'ع'.repeat(2500),
        distractors: Array(10).fill('ع'.repeat(500)),
        choices: Array(10).fill('Choice'),
      }),
      1,
      2,
      'extract',
    ),
  );
});

test('Gemini diagnostics never include raw messages, credentials, tokens or document text', () => {
  const privateText = 'private PDF text and secret credential';
  const payload = {
    error: { status: 'RESOURCE_EXHAUSTED', message: privateText, details: [{ reason: privateText }] },
  };
  assert.deepEqual(geminiDiagnostic(429, 'gemini-3.6-flash', payload), {
    event: 'gemini_request',
    httpStatus: 429,
    model: 'gemini-3.6-flash',
    providerStatus: 'RESOURCE_EXHAUSTED',
    reason: 'quota_or_capacity',
  });
  for (const value of [payload, { error: { status: privateText } }, '<html>' + privateText, null]) {
    assert.ok(!JSON.stringify(geminiDiagnostic(500, privateText, value)).includes(privateText));
  }
  assert.equal(geminiDiagnostic(200, 'gemini-3.6-flash', null).providerStatus, 'OK');
  assert.equal(geminiDiagnostic(null, 'gemini-3.6-flash', null).reason, 'timeout_or_network');
});

test('retry exhaustion cannot produce a countdown; transient delays remain bounded', () => {
  for (const code of ['retry_limit', 'recovery_limit', 'internal_processing_error'])
    assert.equal(retryCountdown(code, 60), 0);
  assert.equal(retryCountdown('provider_rate_limited', 90), 90);
  assert.equal(retryCountdown('provider_timeout', Infinity), 0);
  assert.equal(retryCountdown('rate_limit', 99999), 3600);
});
