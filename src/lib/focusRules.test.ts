import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { focusLevelProgress, focusRemainingSeconds, parseFocusMinutes, runningFocusSession } from './focusRules.ts';

test('custom duration accepts the full 1–300 whole-minute range', () => {
  for (let minutes = 1; minutes <= 300; minutes++) assert.equal(parseFocusMinutes(String(minutes)), minutes * 60);
});

test('empty and invalid drafts stay invalid instead of snapping back to 25', () => {
  for (const draft of ['', ' ', '0', '301', '-1', '1.5', '1e2', 'Infinity', 'NaN', '25x']) assert.equal(parseFocusMinutes(draft), null, draft);
  assert.equal(parseFocusMinutes(' 300 '), 18000);
  assert.equal(parseFocusMinutes('001'), 60);
});

test('an expired running session remains selected so completion can execute', () => {
  const end = '2026-01-01T00:01:00.000Z';
  const session = { id: 's', status: 'running', ends_at: end };
  assert.equal(runningFocusSession([{ status: 'completed' }, session]), session);
  assert.equal(focusRemainingSeconds(end, Date.parse(end) - 1), 1);
  assert.equal(focusRemainingSeconds(end, Date.parse(end)), 0);
  assert.equal(focusRemainingSeconds(end, Date.parse(end) + 10000), 0);
  assert.equal(runningFocusSession([{ status: 'withered' }, { status: 'completed' }]), null);
  assert.equal(focusRemainingSeconds('invalid date', 0), 0);
});

test('level progress follows the SQL square-root boundaries', () => {
  assert.equal(focusLevelProgress(0, 1), 0);
  assert.equal(focusLevelProgress(50, 1), 50);
  assert.equal(focusLevelProgress(100, 2), 0);
  assert.equal(focusLevelProgress(250, 2), 50);
  assert.equal(focusLevelProgress(400, 3), 0);
  assert.equal(focusLevelProgress(8100, 10), 0);
  assert.equal(focusLevelProgress(9000, 10), 900 / 1900 * 100);
  assert.equal(focusLevelProgress(200, 1), 100);
});

test('page integration uses a draft, has no duration presets, and guards stale results', () => {
  // Static integration guard, not a claim of browser/runtime coverage.
  const page = readFileSync(new URL('../pages/FocusRoomsPage.tsx', import.meta.url), 'utf8');
  assert.match(page, /value=\{durationDraft\}/);
  assert.match(page, /setDurationDraft\(event.target.value\)/);
  assert.doesNotMatch(page, /\[5, 15, 25, 50/);
  assert.doesNotMatch(page, /status === 'running' && new Date/);
  assert.match(page, /scopeRef.current !== scope/);
  assert.match(page, /attempt.pending/);
  assert.match(page, /nextAttempt = now \+ 5000/);
});
