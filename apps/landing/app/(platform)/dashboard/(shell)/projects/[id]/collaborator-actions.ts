"use server";

// Server actions for project collaborators. The person acting is always the signed-in viewer; the owner and invite rules are in
// lib/platform/collaborators-data.ts. Hours stay per person, so none of this moves hours.
//   inviteAction    fields: projectId, handle.
//   removeAction    fields: projectId, handle.            The owner removes anyone; a collaborator may remove themself.
//   leaveAction     fields: projectId.                    The viewer leaves, then goes to their projects.
//   mapHackatimeAction fields: projectId, hackatimeProjectName (repeated). A teammate adds their own Hackatime projects.
//   respondAction   fields: projectId, decision ("accept" | "decline").   The invited builder only.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/platform/actions";
import { inviteCollaborator, removeCollaborator, respondToInvite } from "@/lib/platform/collaborators-data";
import { db } from "@/lib/platform/db";
import { mapTeamProjects } from "@/lib/platform/hackatime/data";
import { admissionRefusal } from "@/lib/platform/eligibility-gate";
import { requireWritableViewer } from "@/lib/platform/session";

function text(formData: FormData, name: string): string {
  const raw = formData.get(name);
  return typeof raw === "string" ? raw : "";
}

function refresh(projectId: string) {
  revalidatePath("/dashboard/projects");
  if (/^[A-Za-z0-9_-]{1,64}$/.test(projectId)) revalidatePath(`/dashboard/projects/${projectId}`);
}

export async function inviteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireWritableViewer();
  const notAdmitted = await admissionRefusal(viewer);
  if (notAdmitted) return { status: "error", message: notAdmitted };
  const projectId = text(formData, "projectId");
  const result = await inviteCollaborator(viewer.id, projectId, formData.get("handle"));
  if (!result.ok) return { status: "error", message: result.message };
  refresh(projectId);
  return { status: "saved", message: "Invite sent." };
}

export async function removeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireWritableViewer();
  const notAdmitted = await admissionRefusal(viewer);
  if (notAdmitted) return { status: "error", message: notAdmitted };
  const projectId = text(formData, "projectId");
  const result = await removeCollaborator(viewer.id, projectId, formData.get("handle"));
  if (!result.ok) return { status: "error", message: result.message };
  refresh(projectId);
  return { status: "saved", message: "Removed." };
}

// Leaving redirects: the page it is pressed on is a 404 once the place is gone.
export async function leaveAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireWritableViewer();
  const notAdmitted = await admissionRefusal(viewer);
  if (notAdmitted) return { status: "error", message: notAdmitted };
  const me = await db().person.findUnique({ where: { id: viewer.id }, select: { handle: true } });
  const result = await removeCollaborator(viewer.id, text(formData, "projectId"), me?.handle);
  if (!result.ok) return { status: "error", message: result.message };
  revalidatePath("/dashboard/projects");
  redirect("/dashboard/projects");
}

export async function respondAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireWritableViewer();
  const notAdmitted = await admissionRefusal(viewer);
  if (notAdmitted) return { status: "error", message: notAdmitted };
  const projectId = text(formData, "projectId");
  const decision = text(formData, "decision");
  const result = await respondToInvite(viewer.id, projectId, decision);
  if (!result.ok) return { status: "error", message: result.message };
  refresh(projectId);
  return { status: "saved", message: decision === "accept" ? "You joined the project." : "Declined." };
}

export async function mapHackatimeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireWritableViewer();
  const notAdmitted = await admissionRefusal(viewer);
  if (notAdmitted) return { status: "error", message: notAdmitted };
  const projectId = text(formData, "projectId");
  const names = formData.getAll("hackatimeProjectName").filter((value): value is string => typeof value === "string");
  if (names.length === 0) return { status: "error", message: "Tick a Hackatime project first." };
  const result = await mapTeamProjects(viewer.id, names, projectId);
  if (!result.ok) {
    return { status: "error", message: result.code === "locked" ? "That can't change while this project or the one it belongs to is submitted or approved." : "LOADOUT couldn't add those. Refresh the page and try again." };
  }
  refresh(projectId);
  return { status: "saved", message: "Added to this project." };
}
