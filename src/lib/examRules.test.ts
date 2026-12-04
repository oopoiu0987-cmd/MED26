import { test } from "node:test";
import assert from "node:assert/strict";
import { examBankIds, examConfiguration, examOptions, ExamSaveQueue } from "./examRules.ts";
import { loadGuestExam, saveGuestExam, clearGuestExam } from "./guestExam.ts";
import { getGuestProgress, recordGuestAnswer, recordGuestExamResult, toggleGuestBookmark } from "./guestProgress.ts";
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

test("restart and unrelated URL flags never turn a regular exam into a custom untimed exam", () => {
  assert.equal(examConfiguration("restart=1"), "");
  assert.equal(examConfiguration("restart=1&tracking=anything"), "");
  assert.equal(examConfiguration("seconds=120&count=7&restart=1"), examConfiguration("count=7&seconds=120"));
  assert.deepEqual(examBankIds("banks=a,a,%20b%20,,b", "fallback"), ["a", "b"]);
  assert.deepEqual(examBankIds("", "fallback"), ["fallback"]);
});

test("submission barrier waits for serialized retries and failures recover per question", async () => {
  const queue = new ExamSaveQueue();
  await assert.rejects(queue.enqueue("a", async () => { throw new Error("offline"); }));
  assert.equal(queue.hasFailures, true);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const events: string[] = [];
  const retry = queue.enqueue("a", async () => { events.push("retry"); await gate; events.push("saved"); });
  const second = queue.enqueue("b", async () => { events.push("second"); });
  let submitted = false;
  const barrier = queue.flush().then(() => { submitted = true; });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(submitted, false);
  assert.equal(queue.pending, 2);
  assert.deepEqual(events, ["retry"]);
  release();
  await Promise.all([retry, second, barrier]);
  assert.deepEqual(events, ["retry", "saved", "second"]);
  assert.equal(queue.pending, 0);
  assert.equal(queue.hasFailures, false);
});

test("saving a different answer does not hide an unresolved failed save", async () => {
  const queue = new ExamSaveQueue();
  await assert.rejects(queue.enqueue("a", async () => { throw new Error("offline"); }));
  await queue.enqueue("b", async () => undefined);
  await queue.flush();
  assert.equal(queue.hasFailures, true);
});

test("corrupted guest progress cannot crash learning and valid entries survive", () => {
  storage.set("med26-guest-progress", JSON.stringify({ answers: {
    bad: null, wrong: { selected: -1, correct: "yes", answeredAt: "invalid" },
    [question]: { selected: 1, correct: false, answeredAt: "2026-01-01T00:00:00Z" },
  }, bookmarks: [question, null, question] }));
  const progress = getGuestProgress();
  assert.deepEqual(Object.keys(progress.answers), [question]);
  assert.deepEqual(progress.bookmarks, [question]);
});

test("guest exam results feed review without deleting skipped answers or bookmarks", () => {
  storage.delete("med26-guest-progress");
  recordGuestAnswer("skipped", 0, true);
  toggleGuestBookmark(question);
  recordGuestExamResult([
    { questionId: question, selected: 1, isCorrect: false },
    { questionId: "skipped", selected: null, isCorrect: false },
  ]);
  const progress = getGuestProgress();
  assert.equal(progress.answers[question].correct, false);
  assert.equal(progress.answers.skipped.correct, true);
  assert.deepEqual(progress.bookmarks, [question]);
});
