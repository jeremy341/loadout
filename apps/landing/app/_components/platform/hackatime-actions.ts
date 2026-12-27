"use server";

import { revalidatePath } from "next/cache";
import { databaseConfigured } from "@/lib/platform/db";
import { admissionRefusal } from "@/lib/platform/eligibility-gate";
import type { FormState } from "@/lib/platform/actions";
import { manualRefresh, setProjectHackatime } from "@/lib/platform/hackatime/data";
import { hackatimeLinkEnabled, hackatimeOAuthConfig } from "@/lib/platform/hackatime/oauth";
import { canWriteAsViewer, readViewer, requireWritableViewer } from "@/lib/platform/session";

export type HackatimeActionResult =
  | { ok: true }
  | { ok: false; code: "not-authenticated" | "read-only" | "not-configured" | "rate-limited" | "not-linked" | "provider-error"; retryAt?: string };

export async function refreshHackatimeAction(): Promise<HackatimeActionResult> {
  if (!databaseConfigured()) return { ok: false, code: "not-configured" };
  const viewer = await readViewer();
  if (!viewer) return { ok: false, code: "not-authenticated" };
  // Impersonation is read-only: staff acting as a builder do not change the builder's Hackatime link.
  if (!canWriteAsViewer(viewer)) return { ok: false, code: "read-only" };
  if (!hackatimeLinkEnabled() || !hackatimeOAuthConfig()) return { ok: false, code: "not-configured" };
  const result = await manualRefresh(viewer.id, new Date());
  if (!result.ok) {
    if (result.code === "rate-limited") return { ok: false, code: "rate-limited", retryAt: result.retryAt?.toISOString() };
    if (result.code === "not-linked") return { ok: false, code: "not-linked" };
    return { ok: false, code: "provider-error" };
  }
  revalidatePath("/dashboard/projects/new");
  return { ok: true };
}

export async function setProjectHackatimeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireWritableViewer();
  const notAdmitted = await admissionRefusal(viewer);
  if (notAdmitted) return { status: "error", message: notAdmitted };
  const projectId = String(formData.get("projectId") ?? "");
  const names = formData.getAll("hackatimeProjectName").filter((value): value is string => typeof value === "string");
  const result = await setProjectHackatime(viewer.id, projectId, names);
  if (!result.ok) {
    return { status: "error", message: result.code === "locked" ? "That can't change while this project is submitted or approved." : "LOADOUT couldn't save that. Refresh the page and try again." };
  }
  revalidatePath(`/dashboard/projects/${projectId}`);
  return { status: "saved", message: "Saved." };
}
