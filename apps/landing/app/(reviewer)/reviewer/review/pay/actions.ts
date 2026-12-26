"use server";

import { revalidatePath } from "next/cache";
import { requirePage } from "@/reviewer-dash/lib/guard";
import type { FormState } from "@/lib/platform/actions";
import { changeOre } from "@/lib/platform/ore-grant";
import { RATE_KEYS } from "@/lib/platform/pay-settings";
import { payReviewer, savePaySettings } from "@/lib/platform/pay-settings-data";

const text = (formData: FormData, name: string): string => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

function answer(result: { ok: true } | { ok: false; message: string }, saved: string): FormState {
  if (!result.ok) return { status: "error", message: result.message };
  revalidatePath("/", "layout");
  return { status: "saved", message: saved };
}

export async function savePay(_previous: FormState, formData: FormData): Promise<FormState> {
  const access = await requirePage("owner");
  const reviews = formData.getAll("perkReviews").map(String);
  const perks = formData.getAll("perkText").map(String);
  const input: Record<string, unknown> = {
    // The form asks for the extra percent; the setting is stored as the share of normal pay (100 is none).
    bonusPercent: text(formData, "bonusExtra").trim() ? String(100 + Number(text(formData, "bonusExtra"))) : "",
    // The bonus runs through the whole of its last day, in UTC.
    bonusEndsAt: text(formData, "bonusEndsAt") ? `${text(formData, "bonusEndsAt")}T23:59:59Z` : null,
    // A row with no review count is an unused one.
    perks: reviews.flatMap((count, i) => (count.trim() ? [{ reviews: count, perk: perks[i] ?? "" }] : [])),
  };
  for (const key of RATE_KEYS) input[key] = text(formData, key);
  return answer(await savePaySettings(input, access.session.personId), "Pay saved. It applies to verdicts from now on.");
}

export async function payOut(_previous: FormState, formData: FormData): Promise<FormState> {
  const access = await requirePage("owner");
  // Two presses at once: one pays, the other is told instead of crashing.
  const result = await payReviewer(text(formData, "reviewerId"), access.session.personId).catch(() => ({ ok: false as const, message: "That pay changed while you were paying it. Reload and check." }));
  return answer(result, result.ok ? `Paid ${result.ore} Ore.` : "");
}

export async function grantOre(_previous: FormState, formData: FormData): Promise<FormState> {
  const access = await requirePage("owner");
  const result = await changeOre(
    { who: text(formData, "who"), amount: text(formData, "amount"), direction: text(formData, "direction"), reason: text(formData, "reason") },
    access.session.personId,
  );
  return answer(result, result.ok ? result.message : "");
}
