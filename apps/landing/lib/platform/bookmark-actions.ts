"use server";

// Server action for "Saved" projects. Takes (previous state, FormData) like lib/platform/actions.ts, so a form can use it with
// useActionState, and returns a FormState.
//   toggleBookmark   form field: projectId. Saves the project if it is not saved, removes it if it is. Saving needs a project the
//                    viewer may see (canBookmark), and stops at MAX_BOOKMARKS. Removing always works, even for a project that has
//                    since been hidden. Calling it twice flips twice; the unique (personId, projectId) row keeps it from doubling.
//   The saved state is in the message: "Saved." or "Removed from Saved." (status "saved" in both cases).
// Revalidates /dashboard/explore, the project's Explore page and /dashboard/profile.
import { revalidatePath } from "next/cache";
import { Prisma } from "../generated/prisma/client";
import type { FormState } from "./actions";
import { canBookmark, checkBookmarkLimit, MAX_BOOKMARKS } from "./bookmarks";
import { db } from "./db";
import { admissionRefusal } from "./eligibility-gate";
import { requireSandboxViewer } from "./session";

const NOT_FOUND: FormState = { status: "error", message: "That project was not found." };

export async function toggleBookmark(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireSandboxViewer();
  const notAdmitted = await admissionRefusal(viewer);
  if (notAdmitted) return { status: "error", message: notAdmitted };
  const raw = formData.get("projectId");
  const projectId = typeof raw === "string" ? raw : "";
  if (projectId === "") return NOT_FOUND;
  let outcome: "removed" | "saved" | "limit" | "not-visible";
  try {
    outcome = await db().$transaction(async (tx) => {
      // Serialize this person's count-and-add check so concurrent saves cannot exceed MAX_BOOKMARKS.
      await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${viewer.id} FOR UPDATE`;
      const key = { personId_projectId: { personId: viewer.id, projectId } };
      const existing = await tx.projectBookmark.findUnique({ where: key, select: { id: true } });
      if (existing) {
        await tx.projectBookmark.deleteMany({ where: { personId: viewer.id, projectId } });
        return "removed" as const;
      }

      const project = await tx.project.findUnique({
        where: { id: projectId },
        select: { ownerId: true, status: true, archivedAt: true, rejectedAt: true, owner: { select: { bannedAt: true } } },
      });
      if (!project || !canBookmark({
        viewer: { id: viewer.id },
        project: { ownerId: project.ownerId, status: project.status, ownerBanned: project.owner.bannedAt !== null, archivedAt: project.archivedAt, rejectedAt: project.rejectedAt },
      }).ok) return "not-visible" as const;

      if (!checkBookmarkLimit(await tx.projectBookmark.count({ where: { personId: viewer.id } })).ok) return "limit" as const;
      await tx.projectBookmark.create({ data: { personId: viewer.id, projectId } });
      return "saved" as const;
    });
  } catch (e) {
    // A concurrent save for the same project: the unique row holds the requested saved state.
    if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
    outcome = "saved";
  }

  if (outcome === "not-visible") return NOT_FOUND;
  if (outcome === "limit") return { status: "error", message: `You can save up to ${MAX_BOOKMARKS} projects. Remove one first.` };
  const message = outcome === "removed" ? "Removed from Saved." : "Saved.";
  revalidatePath("/dashboard/explore");
  revalidatePath(`/dashboard/explore/${projectId}`);
  revalidatePath("/dashboard/profile");
  return { status: "saved", message };
}
