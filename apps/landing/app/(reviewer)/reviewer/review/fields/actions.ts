"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/platform/actions";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { createReviewField, moveReviewField, setReviewFieldArchived, updateReviewField } from "@/lib/platform/review-fields-data";
import { optionsFromText } from "@/lib/platform/review-fields";

const PAGE = "/review/fields";

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function draftFrom(formData: FormData) {
  return {
    label: text(formData, "label"),
    help: text(formData, "help"),
    kind: text(formData, "kind"),
    options: optionsFromText(text(formData, "options")),
    required: text(formData, "required") === "on",
    tracks: formData.getAll("tracks").filter((value): value is string => typeof value === "string"),
  };
}

function done(result: { ok: true } | { ok: false; message: string }, ok: string): never {
  redirect(result.ok ? `${PAGE}?ok=${ok}` : `${PAGE}?error=${encodeURIComponent(result.message)}`);
}

// Adding and editing answer the form itself, so what the owner typed stays there when it is refused.
function answer(result: { ok: true } | { ok: false; message: string }, saved: string): FormState {
  if (!result.ok) return { status: "error", message: result.message };
  revalidatePath("/", "layout");
  return { status: "saved", message: saved };
}

export async function addReviewField(_previous: FormState, formData: FormData): Promise<FormState> {
  const access = await requirePage("owner");
  return answer(await createReviewField(draftFrom(formData), access.session.personId), "Field added.");
}

export async function editReviewField(_previous: FormState, formData: FormData): Promise<FormState> {
  const access = await requirePage("owner");
  return answer(await updateReviewField(text(formData, "id"), draftFrom(formData), access.session.personId), "Field saved.");
}

export async function archiveReviewField(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const archived = text(formData, "archive") !== "0";
  done(await setReviewFieldArchived(text(formData, "id"), archived, access.session.personId), archived ? "archived" : "restored");
}

export async function moveField(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  done(await moveReviewField(text(formData, "id"), text(formData, "direction") === "up" ? "up" : "down", access.session.personId), "moved");
}
