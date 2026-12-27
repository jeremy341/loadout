"use server";

import { revalidatePath } from "next/cache";
import { requirePage } from "@/reviewer-dash/lib/guard";
import type { FormState } from "@/lib/platform/actions";
import { undoOreChange } from "@/lib/platform/ore-grant";

export async function undoOre(_previous: FormState, formData: FormData): Promise<FormState> {
  const access = await requirePage("owner");
  const result = await undoOreChange(String(formData.get("entry") ?? ""), access.session.personId);
  if (!result.ok) return { status: "error", message: result.message };
  revalidatePath("/", "layout");
  return { status: "saved", message: result.message };
}
