"use server";

import { redirect } from "next/navigation";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { checkAgeExceptionDraft, grantAgeException } from "@/lib/platform/records-data";

const PAGE = "/review/age-exceptions";
const MAX_PROJECT_ID_LENGTH = 64;

type AgeExceptionErrorCode =
  | "invalid-handle"
  | "short-justification"
  | "long-justification"
  | "project-id-too-long"
  | "unknown-builder"
  | "duplicate"
  | "unknown-project"
  | "project-builder-mismatch"
  | "failed";

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function safeGrantError(error: unknown): AgeExceptionErrorCode {
  const message = error instanceof Error ? error.message : "";
  if (message === "No builder has that handle.") return "unknown-builder";
  if (message === "This handle already has an exception.") return "duplicate";
  if (message === "That project does not exist.") return "unknown-project";
  if (message === "That project belongs to someone else.") return "project-builder-mismatch";
  return "failed";
}

function validationError(checkReason: string): AgeExceptionErrorCode {
  if (checkReason === "Enter a handle.") return "invalid-handle";
  if (checkReason.startsWith("Write a justification")) return "short-justification";
  return "long-justification";
}

function fail(code: AgeExceptionErrorCode): never {
  redirect(`${PAGE}?error=${code}`);
}

export async function addAgeException(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const handle = field(formData, "handle").trim();
  const justification = field(formData, "justification");
  const rawProjectId = field(formData, "projectId").trim();

  const check = checkAgeExceptionDraft(handle, justification, []);
  if (!check.ok) fail(validationError(check.reason));
  if (rawProjectId.length > MAX_PROJECT_ID_LENGTH) fail("project-id-too-long");

  try {
    await grantAgeException(handle, justification, access.session.personId, rawProjectId || null);
  } catch (error) {
    fail(safeGrantError(error));
  }

  redirect(`${PAGE}?created=1`);
}
