"use client";

import { useActionState, useState } from "react";
import { ActionBar } from "@/components/ui/ActionBar";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Field, Textarea } from "@/components/ui/Field";
import { FormErrorSummary } from "@/components/ui/FormErrorSummary";
import { FORM_ANSWER_MAX } from "@/lib/platform/form-contract";
import type { FormQuestionView } from "@/lib/platform/content-data";
import { submitFormAction } from "./actions";
import type { FormActionState } from "./form-state";

const idle: FormActionState = { status: "idle" };

export function ParticipantForm({ formKey, formRevision, questions }: Readonly<{ formKey: string; formRevision: string; questions: readonly FormQuestionView[] }>) {
  const [state, action, pending] = useActionState(submitFormAction, idle);
  const [answers, setAnswers] = useState(() => questions.map(() => ""));
  const [corrected, setCorrected] = useState<Record<number, boolean>>({});

  if (state.status === "saved") {
    return <Callout tone="success" title="Response received" live>Thanks. Your response has been sent.</Callout>;
  }
  if (state.status === "already-submitted") {
    return <Callout title="Already submitted" live>A response from your account is already on file for this form.</Callout>;
  }
  if (state.status === "closed") {
    return <Callout tone="warning" title="Form closed" live>This form is no longer accepting responses.</Callout>;
  }

  const fieldErrors = state.status === "invalid" ? state.errors.map((message, index) => corrected[index] ? undefined : message) : [];
  const summaryErrors = fieldErrors.flatMap((message, index) => message
    ? [{ fieldId: `form-answer-${index}`, message: `${questions[index]?.label ?? `Question ${index + 1}`}: ${message}` }]
    : []);
  const generalError = state.status === "error" ? state.message : state.status === "invalid" && state.message ? state.message : undefined;

  return (
    <form action={action} className="pf-z-form pf-form-response" noValidate onSubmit={() => setCorrected({})}>
      <input type="hidden" name="formKey" value={formKey} />
      <input type="hidden" name="formRevision" value={formRevision} />
      {generalError ? <Callout tone="error" title="Response not sent" live>{generalError}</Callout> : null}
      <FormErrorSummary errors={summaryErrors} />
      <div className="pf-form-fields">
        {questions.map((question, index) => (
          <Field
            key={`${question.key}-${index}`}
            id={`form-answer-${index}`}
            label={question.label}
            required
            error={fieldErrors[index]}
            className="pf-form-field"
          >
            <Textarea
              name={`answer_${index}`}
              rows={4}
              maxLength={FORM_ANSWER_MAX}
              value={answers[index] ?? ""}
              onChange={(event) => {
                setAnswers((previous) => previous.map((answer, answerIndex) => answerIndex === index ? event.target.value : answer));
                setCorrected((previous) => ({ ...previous, [index]: true }));
              }}
            />
          </Field>
        ))}
      </div>
      <ActionBar>
        <Button type="submit" variant="primary" loading={pending} loadingLabel="Sending response...">
          Send response
        </Button>
      </ActionBar>
    </form>
  );
}
