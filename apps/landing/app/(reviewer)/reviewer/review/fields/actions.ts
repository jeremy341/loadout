"use server";

import { redirect } from "next/navigation";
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

export async function addReviewField(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  done(await createReviewField(draftFrom(formData), access.session.personId), "added");
}

export async function editReviewField(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  done(await updateReviewField(text(formData, "id"), draftFrom(formData), access.session.personId), "saved");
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
