import { ProjectComments } from "@/app/(platform)/dashboard/(shell)/projects/[id]/ProjectComments";
import { db } from "@/lib/platform/db";
import { isBookmarked, kudosCounts, kudosGivenIds } from "@/lib/platform/discover-data";
import { listJournal } from "@/lib/platform/journal-data";
import { coverOf, photosByEntry } from "@/lib/platform/media-data";
import { listToolsUsedBy, listUsersOfTool } from "@/lib/platform/profile-data";
import { projectHours } from "@/lib/platform/progress";
import { LIVE_PROJECT } from "@/lib/platform/project-shelf";
import { noOtherGuests } from "@/lib/platform/sponsor-login";
import { PublicProjectView } from "./PublicProjectView";

// Who may open a public project: the same rule for the project page and for its entry pages.
export const publicProjectWhere = (id: string, viewerId: string) => ({
  id, status: { not: "banned" }, ...LIVE_PROJECT, owner: { bannedAt: null, ...noOtherGuests(viewerId) },
});

// Loads the public project page (PublicProjectView draws it). Every project is public, drafts included (owner, 16 Nov 2026). Visitors
// see approved and pending hours and never Ore. A collaborator's page renders this same component (embedded: no back link, and the
// title is a second level heading under that page's own title). Returns null for an unknown, banned or banned-owner project, or
// another sponsor guest's, so the caller can answer 404.
export async function PublicProject({ id, viewerId, embedded = false }: Readonly<{ id: string; viewerId: string; embedded?: boolean }>) {
  const project = await db().project.findFirst({
    where: publicProjectWhere(id, viewerId),
    select: {
      id: true, title: true, description: true, track: true, status: true, repoUrl: true, demoUrl: true, createdAt: true, approvedMinutes: true,
      owner: { select: { id: true, handle: true } },
    },
  });
  if (!project) return null;

  const [users, equippedByOwner, kudos, given, journal, saved] = await Promise.all([
    listUsersOfTool(project.id, viewerId),
    listToolsUsedBy(project.owner.id),
    kudosCounts([project.id]),
    kudosGivenIds(viewerId, [project.id]),
    listJournal(project.id),
    isBookmarked(viewerId, project.id),
  ]);
  const [photos, cover] = await Promise.all([photosByEntry(journal.map((entry) => entry.id)), coverOf(project.id)]);
  const { owner, approvedMinutes, ...facts } = project;

  return (
    <PublicProjectView
      project={{ ...facts, handle: owner.handle }}
      own={owner.id === viewerId}
      hours={projectHours({ approvedMinutes })}
      cover={cover}
      kudos={{ count: kudos[project.id] ?? 0, given: given[project.id] ?? false }}
      saved={saved}
      journal={journal}
      photos={photos}
      tools={equippedByOwner.filter((use) => use.project.id === project.id).map((use) => ({ id: use.id, note: use.note, tool: use.tool }))}
      users={users.filter((use) => use.status === "confirmed").map((use) => ({ id: use.id, handle: use.userHandle }))}
      embedded={embedded}
      comments={<ProjectComments projectId={project.id} viewerId={viewerId} idPrefix={embedded ? "vv-" : ""} />}
    />
  );
}
