import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuestionJson, validateDraft } from './questionImport.ts';

const q = (over: Record<string, unknown> = {}) => ({
  body: 'ما عاصمة مصر؟',
  choices: ['القاهرة', 'الإسكندرية'],
  correctIndex: 0,
  explanation: 'شرح',
  ...over,
});

test('accepts a bare array of questions', () => {
  const r = parseQuestionJson(JSON.stringify([q()]));
  assert.equal(r.issues.length, 0);
  assert.equal(r.questions.length, 1);
  assert.equal(r.questions[0].correctIndex, 0);
});

test('accepts { questions: [...] } and the correct_index alias', () => {
  const { correctIndex: _c, ...rest } = q();
  const r = parseQuestionJson(JSON.stringify({ questions: [{ ...rest, correct_index: 1 }] }));
  assert.equal(r.issues.length, 0);
  assert.equal(r.questions[0].correctIndex, 1);
});

test('reports invalid JSON and wrong top-level shape at line 0', () => {
  assert.equal(parseQuestionJson('{nope').issues[0].line, 0);
  assert.equal(parseQuestionJson('{"a":1}').issues[0].line, 0);
  assert.equal(parseQuestionJson('[]').issues[0].line, 0);
});

test('flags out-of-range and missing answers per question', () => {
  const r = parseQuestionJson(JSON.stringify([q({ correctIndex: 5 }), q({ correctIndex: undefined })]));
  assert.deepEqual(r.issues.map((i) => i.line), [1, 2]);
});

test('flags choices that are not strings or too few', () => {
  const r = parseQuestionJson(JSON.stringify([q({ choices: ['a', 3] }), q({ choices: ['only'] })]));
  assert.equal(r.issues[0].line, 1);
  assert.equal(r.issues[1].line, 2);
});

test('flags non-string explanation and empty body', () => {
  const r = parseQuestionJson(JSON.stringify([q({ explanation: 42 }), q({ body: '   ' })]));
  assert.deepEqual(r.issues.map((i) => i.line), [1, 2]);
});

test('enforces the 1000-question cap and the 5 MB byte cap', () => {
  const many = Array.from({ length: 1001 }, () => q());
  assert.equal(parseQuestionJson(JSON.stringify(many)).issues[0].line, 0);
  assert.equal(parseQuestionJson('[]', 6 * 1024 * 1024).issues[0].line, 0);
});

test('validateDraft trims whitespace before checking emptiness', () => {
  assert.deepEqual(validateDraft({ body: '  ', choices: ['a', 'b'], correctIndex: 0, explanation: '' }), [
    'نص السؤال مطلوب.',
  ]);
  assert.ok(validateDraft({ body: 'x', choices: ['a', ' '], correctIndex: 0, explanation: '' }).length > 0);
});
