"use server";

import { revalidatePath } from "next/cache";
import { databaseConfigured } from "@/lib/platform/db";
import { manualRefresh, unlinkHackatime } from "@/lib/platform/hackatime/data";
import { hackatimeLinkEnabled, hackatimeOAuthConfig } from "@/lib/platform/hackatime/oauth";
import { canWriteAsViewer, readViewer } from "@/lib/platform/session";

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

export async function unlinkHackatimeAction(): Promise<HackatimeActionResult> {
  if (!databaseConfigured()) return { ok: false, code: "not-configured" };
  const viewer = await readViewer();
  if (!viewer) return { ok: false, code: "not-authenticated" };
  if (!canWriteAsViewer(viewer)) return { ok: false, code: "read-only" };
  // With LOADOUT_IMPERSONATION_WRITES on, the audit row names the staff member, not the builder.
  await unlinkHackatime(viewer.id, viewer.impersonation?.actorId ?? viewer.id);
  revalidatePath("/dashboard/projects/new");
  return { ok: true };
}
