import { formConfigView } from "./content-data";
import { db } from "./db";
import { formAcceptsResponses, formResponseRevision, validateFormAnswers } from "./participant-forms";

export type ParticipantForm = {
  config: ReturnType<typeof formConfigView>;
  open: boolean;
  closeAt: unknown;
  submittedAt: Date | null;
};

export type ParticipantFormSubmissionResult =
  | { status: "saved" | "already-submitted" | "closed" | "unknown" }
  | { status: "invalid"; errors: Array<string | undefined>; message?: string };

function storedCloseAt(fields: unknown): unknown {
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) return null;
  return (fields as Record<string, unknown>).closeAt ?? null;
}

export async function getParticipantForm(formKey: string, personId: string): Promise<ParticipantForm | null> {
  const row = await db().formConfig.findUnique({ where: { id: formKey } });
  if (!row) return null;
  const submission = await db().formSubmission.findFirst({
    where: { formId: formKey, personId },
    orderBy: { createdAt: "asc" },
    select: { createdAt: true },
  });
  return {
    config: formConfigView(row),
    open: row.open,
    closeAt: storedCloseAt(row.fields),
    submittedAt: submission?.createdAt ?? null,
  };
}

export async function submitParticipantForm(
  formKey: string,
  personId: string,
  rawAnswers: readonly unknown[],
  expectedRevision: string,
  now: Date = new Date(),
): Promise<ParticipantFormSubmissionResult> {
  if (!/^[a-z0-9_-]{1,50}$/.test(formKey) || !personId) return { status: "unknown" };

  return db().$transaction(async (tx) => {
    // Let readers/submissions share the form row while an owner update waits, then serialize this form/person pair so
    // simultaneous browser posts cannot both pass the existing-submission check without requiring a schema migration.
    await tx.$queryRaw`SELECT "id" FROM "FormConfig" WHERE "id" = ${formKey} FOR SHARE`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${formKey}), hashtext(${personId}))`;

    const row = await tx.formConfig.findUnique({ where: { id: formKey } });
    if (!row) return { status: "unknown" } as const;

    const existing = await tx.formSubmission.findFirst({
      where: { formId: formKey, personId },
      select: { id: true },
    });
    if (existing) return { status: "already-submitted" } as const;

    const config = formConfigView(row);
    if (!formAcceptsResponses({ open: row.open, closeAt: storedCloseAt(row.fields) }, now)) return { status: "closed" } as const;
    if (expectedRevision !== formResponseRevision(formKey, config)) {
      return { status: "invalid", errors: [], message: "This form changed after you opened it. Reload and try again." } as const;
    }

    const checked = validateFormAnswers(config.questions, rawAnswers);
    if (!checked.ok) return { status: "invalid", errors: checked.errors, message: checked.message } as const;

    const person = await tx.person.findUnique({ where: { id: personId }, select: { displayName: true, slackId: true } });
    if (!person) return { status: "unknown" } as const;

    await tx.formSubmission.create({
      data: {
        formId: formKey,
        personId,
        data: {
          answers: checked.answers,
          name: person.displayName,
          slack_id: person.slackId ?? "",
          status: "pending",
        },
      },
    });
    return { status: "saved" } as const;
  });
}
