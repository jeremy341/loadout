import { describe, expect, test } from "bun:test";
import {
  formAcceptsResponses,
  formQuestionsReady,
  formResponseRevision,
  validateFormAnswers,
} from "./participant-forms";
import { FORM_ANSWER_MAX, FORM_QUESTIONS_MAX } from "./form-contract";

const now = new Date("2026-12-09T12:00:00.000Z");
const questions = [
  { key: "reason", label: "Why do you want to join?" },
  { key: "experience", label: "What have you tried?" },
];

describe("participant form availability", () => {
  test("requires the saved open flag and a future close time", () => {
    expect(formAcceptsResponses({ open: true, closeAt: null }, now)).toBe(true);
    expect(formAcceptsResponses({ open: true, closeAt: "2026-12-09T12:01:00.000Z" }, now)).toBe(true);
    expect(formAcceptsResponses({ open: true, closeAt: now.toISOString() }, now)).toBe(false);
    expect(formAcceptsResponses({ open: false, closeAt: null }, now)).toBe(false);
    expect(formAcceptsResponses({ open: true, closeAt: "not-a-date" }, now)).toBe(false);
    expect(formAcceptsResponses({ open: true, closeAt: 123 }, now)).toBe(false);
  });

  test("only renders a saved, unique question set within the editor limit", () => {
    expect(formQuestionsReady(questions)).toBe(true);
    expect(formQuestionsReady([])).toBe(false);
    expect(formQuestionsReady([{ key: "same", label: "First?" }, { key: "same", label: "Second?" }])).toBe(false);
    expect(formQuestionsReady([{ key: "  why", label: "Why?" }])).toBe(false);
    expect(formQuestionsReady(Array.from({ length: FORM_QUESTIONS_MAX + 1 }, (_, i) => ({ key: `q${i}`, label: `Question ${i}` })))).toBe(false);
  });

  test("revision changes when the visible form content or question order changes", () => {
    const config = { title: "Application", description: "Tell us about it.", close_at: null, questions };
    const original = formResponseRevision("application", config);
    expect(formResponseRevision("application", config)).toBe(original);
    expect(formResponseRevision("other-form", config)).not.toBe(original);
    expect(formResponseRevision("application", { ...config, title: "Updated application" })).not.toBe(original);
    expect(formResponseRevision("application", { ...config, questions: [...questions].reverse() })).not.toBe(original);
    expect(formResponseRevision("application", { ...config, questions: [{ ...questions[0], label: "New wording" }, questions[1]] })).not.toBe(original);
  });
});

describe("participant form answer validation", () => {
  test("trims and keys answers with the saved question keys", () => {
    expect(validateFormAnswers(questions, ["  Because I want to help.  ", "  I built a small tool. "])).toEqual({
      ok: true,
      answers: { reason: "Because I want to help.", experience: "I built a small tool." },
    });
  });

  test("requires one non-empty text answer for every saved question", () => {
    expect(validateFormAnswers(questions, ["  ", 42])).toEqual({
      ok: false,
      errors: ["Enter an answer.", "Enter an answer."],
    });
  });

  test("enforces the server answer limit and rejects an answer longer than it", () => {
    expect(validateFormAnswers([{ key: "answer", label: "Answer" }], ["x".repeat(FORM_ANSWER_MAX)])).toEqual({
      ok: true,
      answers: { answer: "x".repeat(FORM_ANSWER_MAX) },
    });
    expect(validateFormAnswers([{ key: "answer", label: "Answer" }], ["x".repeat(FORM_ANSWER_MAX + 1)])).toEqual({
      ok: false,
      errors: [`Keep this answer to ${FORM_ANSWER_MAX.toLocaleString("en-US")} characters or fewer.`],
    });
  });

  test("counts a posted CRLF line break as one character, as the textarea did", () => {
    const lines = "x".repeat(99) + "\n";
    const allowed = lines.repeat(FORM_ANSWER_MAX / 100);
    expect(validateFormAnswers([{ key: "answer", label: "Answer" }], [allowed.replace(/\n/g, "\r\n")])).toEqual({
      ok: true,
      answers: { answer: allowed.trim() },
    });
  });

  test("refuses extra values when the saved form changed after rendering", () => {
    expect(validateFormAnswers(questions, ["first", "second", "unsaved question"])).toEqual({
      ok: false,
      errors: [],
      message: "This form changed after you opened it. Reload and try again.",
    });
  });

  test("safely stores unusual editor keys as own answer properties", () => {
    const result = validateFormAnswers([{ key: "__proto__", label: "Your answer" }], ["A plain response"]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(Object.hasOwn(result.answers, "__proto__")).toBe(true);
      expect(result.answers["__proto__"]).toBe("A plain response");
    }
  });
});
