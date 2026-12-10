"use server";

import { revalidatePath } from "next/cache";
import { databaseConfigured } from "@/lib/platform/db";
import { manualRefresh, unlinkHackatime } from "@/lib/platform/hackatime/data";
import { hackatimeLinkEnabled, hackatimeOAuthConfig } from "@/lib/platform/hackatime/oauth";
import { readViewer } from "@/lib/platform/session";

export type HackatimeActionResult =
  | { ok: true }
  | { ok: false; code: "not-authenticated" | "not-configured" | "rate-limited" | "not-linked" | "provider-error"; retryAt?: string };

export async function refreshHackatimeAction(): Promise<HackatimeActionResult> {
  if (!databaseConfigured()) return { ok: false, code: "not-configured" };
  const viewer = await readViewer();
  if (!viewer) return { ok: false, code: "not-authenticated" };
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
  await unlinkHackatime(viewer.id);
  revalidatePath("/dashboard/projects/new");
  return { ok: true };
}
