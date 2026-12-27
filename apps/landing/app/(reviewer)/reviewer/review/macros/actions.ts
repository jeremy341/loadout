"use server";

import { revalidatePath } from "next/cache";
import { requirePage } from "@/reviewer-dash/lib/guard";
import type { FormState } from "@/lib/platform/actions";
import { deleteTeamMacro, saveTeamMacro } from "@/lib/platform/team-macros-data";

const text = (formData: FormData, name: string): string => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

export async function saveMacro(_previous: FormState, formData: FormData): Promise<FormState> {
  const access = await requirePage("owner");
  const result = await saveTeamMacro(text(formData, "id"), { trigger: text(formData, "trigger"), label: text(formData, "label"), text: text(formData, "text") }, access.session.personId);
  if (!result.ok) return { status: "error", message: result.message };
  revalidatePath("/", "layout");
  return { status: "saved", message: "Macro saved." };
}

export async function deleteMacro(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  await deleteTeamMacro(text(formData, "id"), access.session.personId);
  revalidatePath("/", "layout");
}
