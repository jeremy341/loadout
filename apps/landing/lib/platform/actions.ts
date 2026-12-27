"use server";

import { NOT_ARCHIVED } from "./project-shelf";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { checkReason, recordAudit } from "./audit";
import { db } from "./db";
import { admissionRefusal, eligibilityRefusal } from "./eligibility-gate";
import { forgetFlag, isKnownFlag, KNOWN_FLAGS, writeFlag } from "./flags";
import { lockProjectJournal } from "./journal-lock";
import { removeImage, removeNoteImages } from "./media-store";
import { checkProjectInput, deleteConfirmed, deleteRefusal, SOFTWARE_TRACKS, trackForEdit } from "./projects";
import { checkProjectRecordInput } from "./project-record";
import { mapProjectNamesInTransaction } from "./hackatime/data";
import { checkLimit } from "./rate-limit-db";
import { requireAccess, requireSandboxViewer } from "./session";
import { HELD_MESSAGE, isLocked, lockedReason, OPEN_STATUSES } from "./ship";

export type FormState =
  | { status: "idle" }
  | { status: "error"; message: string; field?: string }
  | { status: "saved"; message: string; href?: string };

const CREATE_RATE = { limit: 10, windowMs: 60_000 } as const;

class HackatimeMappingError extends Error {
  constructor(readonly code: "not-found" | "locked") { super(code); }
}

// A builder starts a project. Any signed-in, active builder can do this; it is not a staff write, so no audit row.
export async function createProject(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireSandboxViewer();
  const notAdmitted = await admissionRefusal(viewer);
  if (notAdmitted) return { status: "error", message: notAdmitted };
  const refusal = await eligibilityRefusal(viewer);
  if (refusal) return { status: "error", message: refusal };
  const checked = checkProjectInput({
    title: formData.get("title"),
    description: formData.get("description"),
    track: formData.get("track"),
    repoUrl: formData.get("repoUrl"),
    demoUrl: formData.get("demoUrl"),
  });
  if (!checked.ok) return { status: "error", field: checked.field, message: checked.message };

  // About ten new projects a minute per builder, counted in the database so every instance agrees.
  const limit = await checkLimit({ key: `project-create:${viewer.id}:minute`, ...CREATE_RATE });
  if (!limit.ok) return { status: "error", message: "You're creating projects very quickly. Wait a minute and try again." };

  const names = typeof checked.input.track === "string" && (SOFTWARE_TRACKS as readonly string[]).includes(checked.input.track)
    ? formData.getAll("hackatimeProjectName").filter((value): value is string => typeof value === "string")
    : [];
  let project: { id: string; mapped: number };
  try {
    project = await db().$transaction(async (tx) => {
      const created = await tx.project.create({
        data: {
          ownerId: viewer.id,
          title: checked.input.title,
          description: checked.input.description,
          track: checked.input.track,
          repoUrl: checked.input.repoUrl,
          demoUrl: checked.input.demoUrl,
        },
        select: { id: true },
      });
      if (names.length === 0) return { ...created, mapped: 0 };
      const mapping = await mapProjectNamesInTransaction(tx, viewer.id, names, created.id);
      if (!mapping.ok) throw new HackatimeMappingError(mapping.code);
      return { ...created, mapped: mapping.mapped };
    });
  } catch (error) {
    if (error instanceof HackatimeMappingError) {
      return {
        status: "error",
        message: error.code === "locked"
          ? "One of those Hackatime projects belongs to a submitted or approved project, so it can't move. Untick it and try again."
          : "Your Hackatime link changed. Refresh the page before creating this project.",
      };
    }
    throw error;
  }
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/projects");
  const mappingNote = project.mapped ? ` ${project.mapped} Hackatime projects mapped.` : "";
  return { status: "saved", message: `${checked.input.title} is in your projects.${mappingNote}`, href: `/dashboard/projects/${project.id}?created=1` };
}

// A builder edits their own project. The owner check is part of the query, so another builder's id changes nothing.
export async function updateProject(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireSandboxViewer();
  const notAdmitted = await admissionRefusal(viewer);
  if (notAdmitted) return { status: "error", message: notAdmitted };
  const id = String(formData.get("id") ?? "");
  const checked = checkProjectInput({
    title: formData.get("title"),
    description: formData.get("description"),
    track: formData.get("track"),
  }, "edit");
  if (!checked.ok) return { status: "error", field: checked.field, message: checked.message };

  const recordInput: Parameters<typeof checkProjectRecordInput>[0] = {};
  if (formData.has("capabilityStatement")) recordInput.capabilityStatement = formData.get("capabilityStatement");
  if (formData.has("openSourceLicense")) recordInput.openSourceLicense = formData.get("openSourceLicense");
  const record = checkProjectRecordInput(recordInput);
  if (!record.ok) return { status: "error", field: record.field, message: record.message };

  const current = await db().project.findFirst({ where: { id, ownerId: viewer.id, ...NOT_ARCHIVED }, select: { status: true, track: true, approvedMinutes: true } });
  if (!current) return { status: "error", message: "That project was not found." };
  if (isLocked(current.status)) return { status: "error", message: lockedReason(current.status) ?? "This project can't change right now." };
  const savedTrack = trackForEdit({ currentTrack: current.track, approvedMinutes: current.approvedMinutes, requestedTrack: checked.input.track });
  const result = await db().project.updateMany({
    where: { id, ownerId: viewer.id, status: { in: [...OPEN_STATUSES] }, track: current.track, approvedMinutes: current.approvedMinutes },
    data: { title: checked.input.title, description: checked.input.description, track: savedTrack.track, ...record.input },
  });
  if (result.count === 0) return { status: "error", message: "This project changed while you were editing. Reload it and try again." };
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/projects");
  revalidatePath(`/dashboard/projects/${id}`);
  return {
    status: "saved",
    message: savedTrack.kept
      ? `Project saved. Its track stays ${savedTrack.track ?? "unchanged"} because approved progress is tied to it.`
      : "Project saved.",
  };
}

// A builder deletes their own project. The name has to be typed back, and the project goes for good.
export async function deleteProject(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireSandboxViewer();
  const notAdmitted = await admissionRefusal(viewer);
  if (notAdmitted) return { status: "error", message: notAdmitted };
  const id = String(formData.get("id") ?? "");
  const project = await db().project.findFirst({ where: { id, ownerId: viewer.id, ...NOT_ARCHIVED }, select: { id: true, title: true, status: true, approvedMinutes: true, heldAt: true, rejectedAt: true } });
  if (!project) return { status: "error", message: "That project was not found." };
  if (project.heldAt) return { status: "error", message: HELD_MESSAGE };
  // A rejection opens the project for fixing, not for removing what was rejected.
  if (project.rejectedAt) return { status: "error", message: "A rejected project stays. Fix it and ship it again, or ask support." };
  // An approved, paid project reopened for an update is a draft again, so the status lock alone would let it go.
  const approved = deleteRefusal(project);
  if (approved) return { status: "error", message: approved };
  // Same lock as updateProject: a submitted, in-review, approved or banned project can't be deleted from here.
  if (isLocked(project.status)) return { status: "error", message: lockedReason(project.status) ?? "This project can't be deleted right now." };
  if (!deleteConfirmed(formData.get("confirm"), project.title)) {
    return { status: "error", field: "confirm", message: "Type the project name exactly to confirm." };
  }

  // The uploaded files go with the project. Uploads take the journal lock before creating a media row, so reading the paths and
  // deleting under it means an upload is either cleaned up here or sees the project is gone and removes its own file.
  const result = await db().$transaction(async (tx) => {
    await lockProjectJournal(tx, project.id);
    const files = await tx.journalMedia.findMany({ where: { projectId: project.id }, select: { path: true } });
    // The status and the hold are part of the delete, so a project submitted or held a moment ago is not removed.
    const removed = await tx.project.deleteMany({ where: { id: project.id, ownerId: viewer.id, status: { in: [...OPEN_STATUSES] }, approvedMinutes: 0, heldAt: null, rejectedAt: null } });
    return { removed: removed.count > 0, files };
  });
  if (!result.removed) return { status: "error", message: "This project can't be deleted right now." };
  for (const file of result.files) await removeImage(file.path).catch(() => console.warn("project.media_cleanup_failed"));
  await removeNoteImages(project.id).catch(() => console.warn("project.media_cleanup_failed"));
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/projects");
  redirect("/dashboard/projects");
}

export async function setFlagState(_prev: FormState, formData: FormData): Promise<FormState> {
  const actor = await requireAccess("owner");
  const name = String(formData.get("name") ?? "");
  if (!isKnownFlag(name)) return { status: "error", message: "That flag is not known." };
  const reason = checkReason(formData.get("reason"));
  if (!reason.ok) return { status: "error", field: "reason", message: reason.message };
  const enabled = formData.get("target") === "on";

  await db().$transaction(async (tx) => {
    const before = await tx.featureFlag.findUnique({ where: { name } });
    await writeFlag(name, enabled, tx);
    await recordAudit(tx, {
      actorId: actor.id,
      action: "flag.set",
      targetType: "flag",
      targetId: name,
      reason: reason.reason,
      before: { enabled: before?.enabled ?? false },
      after: { enabled },
    });
  });
  forgetFlag(name);
  revalidatePath("/reviewer/flags");
  revalidatePath("/reviewer/audit");
  return { status: "saved", message: `${KNOWN_FLAGS[name]} is ${enabled ? "on" : "off"}.` };
}
