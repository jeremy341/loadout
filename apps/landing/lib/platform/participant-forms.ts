import type { FormConfigView, FormQuestionView } from "./content-data";
import { FORM_ANSWER_MAX, FORM_QUESTION_KEY_MAX, FORM_QUESTION_LABEL_MAX, FORM_QUESTIONS_MAX } from "./form-contract";

export type FormAnswersValidation =
  | { ok: true; answers: Record<string, string> }
  | { ok: false; errors: Array<string | undefined>; message?: string };

export function formResponseRevision(
  formKey: string,
  config: Pick<FormConfigView, "title" | "description" | "close_at" | "questions">,
): string {
  return JSON.stringify([
    formKey,
    config.title,
    config.description,
    config.close_at,
    config.questions.map(({ key, label }) => [key, label]),
  ]);
}

export function formAcceptsResponses(input: { open: boolean; closeAt: unknown }, now: Date): boolean {
  if (!input.open) return false;
  if (input.closeAt === null || input.closeAt === undefined) return true;
  if (typeof input.closeAt !== "string") return false;
  const closesAt = new Date(input.closeAt);
  return Number.isFinite(closesAt.getTime()) && closesAt.getTime() > now.getTime();
}

export function formQuestionsReady(questions: readonly FormQuestionView[]): boolean {
  if (!Array.isArray(questions) || questions.length === 0 || questions.length > FORM_QUESTIONS_MAX) return false;
  const seen = new Set<string>();
  for (const question of questions) {
    if (!question || typeof question.key !== "string" || typeof question.label !== "string") return false;
    const key = question.key.trim();
    const label = question.label.trim();
    if (!key || key !== question.key || key.length > FORM_QUESTION_KEY_MAX) return false;
    if (!label || label !== question.label || label.length > FORM_QUESTION_LABEL_MAX) return false;
    if (seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}

export function validateFormAnswers(
  questions: readonly FormQuestionView[],
  rawAnswers: readonly unknown[],
): FormAnswersValidation {
  if (!formQuestionsReady(questions)) {
    return { ok: false, errors: [], message: "This form is not ready to accept responses." };
  }
  if (rawAnswers.slice(questions.length).some((answer) => answer !== undefined)) {
    return { ok: false, errors: [], message: "This form changed after you opened it. Reload and try again." };
  }

  const errors = questions.map((): string | undefined => undefined);
  const answers: Array<[string, string]> = [];
  questions.forEach((question, index) => {
    // A form post sends a textarea's line breaks as CRLF, which would count twice against the limit the textarea showed.
    const given = rawAnswers[index];
    const raw = typeof given === "string" ? given.replace(/\r\n?/g, "\n") : given;
    if (typeof raw !== "string" || raw.trim().length === 0) {
      errors[index] = "Enter an answer.";
      return;
    }
    if (raw.length > FORM_ANSWER_MAX) {
      errors[index] = `Keep this answer to ${FORM_ANSWER_MAX.toLocaleString("en-US")} characters or fewer.`;
      return;
    }
    answers.push([question.key, raw.trim()]);
  });
  if (errors.some(Boolean)) return { ok: false, errors };

  // fromEntries creates own data properties, including for keys such as "__proto__".
  return { ok: true, answers: Object.fromEntries(answers) };
}
