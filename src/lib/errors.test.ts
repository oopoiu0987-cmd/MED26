import { test } from "node:test";
import assert from "node:assert/strict";
import { describeError } from "./errors.ts";

test("exam-open block explains itself instead of 'not found'", () => {
  const msg = describeError({ code: "42501", message: "answer blocked: exam open" });
  assert.match(msg, /امتحان مفتوح/);
  assert.doesNotMatch(msg, /غير موجود/);
});

test("exam timing and closed-attempt errors are clear Arabic", () => {
  assert.match(describeError({ code: "P0001", message: "time is up" }), /انتهى وقت الامتحان/);
  assert.match(describeError({ code: "P0001", message: "attempt is closed" }), /تسليم/);
  assert.match(describeError({ code: "P0001", message: "submit the open exam first" }), /أنهِ الامتحان المفتوح/);
});

test("message rules win over generic codes; unknown errors get a neutral fallback", () => {
  assert.match(describeError({ code: "P0002", message: "question not found" }), /غير متاح حالياً/);
  assert.match(describeError({ code: "P0002", message: "something else" }), /غير موجود/);
  assert.equal(describeError(new Error("x")), "تعذّر تنفيذ العملية. حاول مرة أخرى.");
});
