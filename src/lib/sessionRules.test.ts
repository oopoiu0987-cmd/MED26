import { test } from "node:test";
import assert from "node:assert/strict";
import { ATTEMPT_LABEL, attemptState, isUnfinished, needsRestartConfirmation, percent } from "./sessionRules.ts";

test("unfinished means some but not all questions answered", () => {
  assert.equal(isUnfinished(0, 10), false);
  assert.equal(isUnfinished(3, 10), true);
  assert.equal(isUnfinished(10, 10), false);
  assert.equal(isUnfinished(0, 0), false);
});

test("percent rounds and tolerates empty totals", () => {
  assert.equal(percent(7, 9), 78);
  assert.equal(percent(0, 0), 0);
  assert.equal(percent(5, 5), 100);
});

test("attempt state separates open, completed and closed (abandoned) attempts", () => {
  assert.equal(attemptState({ status: "in_progress", abandoned: false }), "open");
  assert.equal(attemptState({ status: "submitted", abandoned: false }), "completed");
  assert.equal(attemptState({ status: "submitted", abandoned: true }), "closed");
  assert.equal(ATTEMPT_LABEL.closed, "مُنهى");
});

test("restart asks for confirmation only when work would be lost", () => {
  assert.equal(needsRestartConfirmation({ answered: 0, total: 5, examOpen: false }), false);
  assert.equal(needsRestartConfirmation({ answered: 2, total: 5, examOpen: false }), true);
  assert.equal(needsRestartConfirmation({ answered: 5, total: 5, examOpen: false }), false);
  assert.equal(needsRestartConfirmation({ answered: 0, total: 5, examOpen: true }), true);
});
