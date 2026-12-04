import test from 'node:test';
import assert from 'node:assert/strict';
import { throwPlatformError } from './platformErrors.ts';
import { UserError } from './errors.ts';
test('server publication errors remain actionable Arabic', () => {
  assert.throws(() => throwPlatformError({ code: 'P0001', message: 'add a question or PDF before publishing' }), /قبل نشر البنك/);
});
test('a stale reorder scope requests a reload rather than suggesting invalid content', () => {
  assert.throws(() => throwPlatformError({ code: '22023', message: 'order changed; reload the complete list' }), /أعد تحميل القائمة كاملة/);
});
test('an active exam content lock explains why an archive cannot proceed', () => {
  assert.throws(() => throwPlatformError({ code: 'P0001', message: 'questions are used by an open exam' }), /امتحان مفتوح/);
});
test('missing migrations do not encourage disabling RLS or redirecting to another database', () => {
  assert.throws(() => throwPlatformError({ code: 'PGRST202' }), (error) => {
    assert.ok(error instanceof UserError);
    assert.match(error.message, /الترحيلات/);
    assert.doesNotMatch(error.message, /لا تستخدم قاعدة الإنتاج/);
    return true;
  });
});
