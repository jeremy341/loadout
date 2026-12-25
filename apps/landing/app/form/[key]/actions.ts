"use server";

import { admissionRefusal } from "@/lib/platform/eligibility-gate";
import { requireWritableViewer } from "@/lib/platform/session";
import { FORM_QUESTIONS_MAX } from "@/lib/platform/form-contract";
import { submitParticipantForm } from "@/lib/platform/participant-forms-data";
import type { FormActionState } from "./form-state";

export async function submitFormAction(_previous: FormActionState, formData: FormData): Promise<FormActionState> {
  const viewer = await requireWritableViewer();
  const notAdmitted = await admissionRefusal(viewer);
  if (notAdmitted) return { status: "error", message: notAdmitted };
  const formKey = formData.get("formKey");
  if (typeof formKey !== "string") return { status: "error", message: "This form is no longer available." };
  const formRevision = formData.get("formRevision");
  if (typeof formRevision !== "string") return { status: "error", message: "This form changed after you opened it. Reload and try again." };

  const answers = Array.from({ length: FORM_QUESTIONS_MAX }, (_, index) => {
    const values = formData.getAll(`answer_${index}`);
    if (values.length === 0) return undefined;
    return values.length === 1 ? values[0] : values;
  });

  try {
    const result = await submitParticipantForm(formKey, viewer.id, answers, formRevision);
    switch (result.status) {
      case "saved":
        return { status: "saved" };
      case "already-submitted":
        return { status: "already-submitted" };
      case "closed":
        return { status: "closed" };
      case "invalid":
        return result;
      case "unknown":
        return { status: "error", message: "This form is no longer available." };
    }
  } catch {
    return { status: "error", message: "We couldn't save your response. Please try again." };
  }
}
