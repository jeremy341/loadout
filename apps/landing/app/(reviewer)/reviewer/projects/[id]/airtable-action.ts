"use server";

// Pixl's "Send to Airtable" / "Re-send to Airtable" button on the staff project page. Owners only.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sendProjectToAirtable } from "@/lib/platform/airtable-submit";
import { recordAudit } from "@/lib/platform/audit";
import { db } from "@/lib/platform/db";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { withNotice } from "@/reviewer-dash/lib/sample/referer";

export async function sendToAirtable(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const seq = Number(formData.get("projectId"));
  if (!Number.isSafeInteger(seq) || seq <= 0) return;
  const page = `/projects/${seq}`;
  const project = await db().project.findUnique({ where: { seq }, select: { id: true } });
  if (!project) redirect(withNotice(page, "error", "That project was not found."));
  const result = await sendProjectToAirtable(project.id);
  await recordAudit(db(), { actorId: access.session.personId, action: "airtable.send", targetType: "project", targetId: project.id, reason: result.ok ? "Sent to Airtable." : "Sending to Airtable failed." });
  revalidatePath(`/reviewer/projects/${seq}`);
  redirect(withNotice(page, result.ok ? "ok" : "error", result.ok ? "Sent to Airtable." : result.error));
}
