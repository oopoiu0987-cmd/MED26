import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPdfPath, displayPdfName, validatePdf, MAX_PDF_BYTES } from './pdfRules.ts';
import { describeError, UserError } from './errors.ts';
import { moveId } from './ordering.ts';

test('buildPdfPath keeps the bank prefix and strips traversal', () => {
  assert.equal(buildPdfPath('b1', '../../etc passwd.pdf', 'u'), 'b1/u-etc_passwd.pdf');
  assert.equal(buildPdfPath('b1', 'مرحبا.pdf', 'u'), 'b1/u-bank.pdf');
  assert.equal(buildPdfPath('b1', 'Anatomy 01.PDF', 'u'), 'b1/u-Anatomy_01.pdf');
});

test('displayPdfName removes the unique id prefix', () => {
  const id = '3f2b8c1e-1a2b-4c3d-8e9f-0a1b2c3d4e5f';
  assert.equal(displayPdfName(`b1/${id}-Anatomy.pdf`), 'Anatomy.pdf');
});

test('validatePdf rejects non-PDF, empty and oversized files', () => {
  assert.ok(validatePdf({ type: 'image/png', size: 10 }));
  assert.ok(validatePdf({ type: 'application/pdf', size: 0 }));
  assert.ok(validatePdf({ type: 'application/pdf', size: MAX_PDF_BYTES + 1 }));
  assert.equal(validatePdf({ type: 'application/pdf', size: 1000 }), null);
});

test('describeError maps known codes and never leaks raw messages', () => {
  assert.match(describeError({ code: '42501', message: 'x' }), /صلاحية/);
  assert.match(describeError(new Error('secret table detail')), /تعذّر/);
  assert.equal(describeError(new UserError('أضف سؤالاً أولاً.')), 'أضف سؤالاً أولاً.');
});

test('moveId swaps neighbours and refuses out-of-range moves', () => {
  assert.deepEqual(moveId(['a', 'b', 'c'], 1, -1), ['b', 'a', 'c']);
  assert.deepEqual(moveId(['a', 'b', 'c'], 1, 1), ['a', 'c', 'b']);
  assert.equal(moveId(['a', 'b'], 0, -1), null);
  assert.equal(moveId(['a', 'b'], 1, 1), null);
});
