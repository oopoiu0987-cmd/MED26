import { test } from "node:test";
import assert from "node:assert/strict";
import { examOptions } from "./examRules.ts";
import { loadGuestExam, saveGuestExam, clearGuestExam } from "./guestExam.ts";
const question = "90000000-0000-0000-0000-000000000040";
const storage = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
    removeItem: (k: string) => storage.delete(k),
  },
});
test("exam configuration accepts untimed and timed sessions with explicit ordering", () => {
  assert.deepEqual(examOptions("count=12&seconds=0&random=false"), {
    count: 12,
    seconds: 0,
    random: false,
  });
  assert.equal(examOptions("seconds=14400").seconds, 14400);
});
test("invalid, fractional, negative and oversized URL options cannot produce broken timers", () => {
  for (const value of ["NaN", "Infinity", "-1", "0.5", "9999999999", ""]) {
    assert.equal(examOptions(`count=${value}`).count, 50);
    if (value !== "") assert.equal(examOptions(`seconds=${value}`).seconds, 0);
  }
});
test("untimed guest exams preserve answers and flags across reloads and clear on submit", () => {
  const draft = {
    startedAt: Date.now(),
    timeLimitSeconds: 0,
    questionIds: [question],
    answers: { [question]: 1 },
    flags: [question],
  };
  saveGuestExam("bank", draft);
  assert.deepEqual(loadGuestExam("bank"), draft);
  clearGuestExam("bank");
  assert.equal(loadGuestExam("bank"), null);
});
test("malformed local drafts fail closed instead of producing NaN timers or foreign answers", () => {
  const key = "med26-guest-exam-bank";
  for (const value of [
    "{",
    "null",
    JSON.stringify({
      startedAt: 1,
      timeLimitSeconds: -1,
      questionIds: [question],
      answers: {},
    }),
    JSON.stringify({
      startedAt: 1,
      timeLimitSeconds: 0,
      questionIds: [question],
      answers: { foreign: 1 },
    }),
  ]) {
    storage.set(key, value);
    assert.equal(loadGuestExam("bank"), null);
  }
});
