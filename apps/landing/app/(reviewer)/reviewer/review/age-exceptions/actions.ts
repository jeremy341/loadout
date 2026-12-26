"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/platform/actions";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { checkAgeExceptionDraft, grantAgeException, removeAgeException } from "@/lib/platform/records-data";

const PAGE = "/review/age-exceptions";
const MAX_PROJECT_ID_LENGTH = 64;

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

// What the form says back. A refusal is returned, not redirected to, so what the owner typed stays in the fields.
const REFUSALS = new Set(["No builder has that handle.", "This handle already has an exception.", "That project does not exist.", "That project belongs to someone else."]);

const refuse = (message: string): FormState => ({ status: "error", message });

export async function addAgeException(_previous: FormState, formData: FormData): Promise<FormState> {
  const access = await requirePage("owner");
  const handle = field(formData, "handle").trim();
  const justification = field(formData, "justification");
  const rawProjectId = field(formData, "projectId").trim();

  const check = checkAgeExceptionDraft(handle, justification, []);
  if (!check.ok) return refuse(check.reason);
  if (rawProjectId.length > MAX_PROJECT_ID_LENGTH) return refuse("That ship number is too long.");

  try {
    await grantAgeException(handle, justification, access.session.personId, rawProjectId || null);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return refuse(REFUSALS.has(message) ? message : "Could not add that age exception. Check the details and try again.");
  }

  revalidatePath("/", "layout");
  return { status: "saved", message: "Age exception added." };
}

export async function deleteAgeException(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  await removeAgeException(field(formData, "id"), access.session.personId);
  revalidatePath("/", "layout");
  redirect(`${PAGE}?removed=1`);
}
