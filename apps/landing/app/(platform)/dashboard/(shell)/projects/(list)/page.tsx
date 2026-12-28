import { NOT_ARCHIVED } from "@/lib/platform/project-shelf";
import type { Metadata } from "next";
import Link from "next/link";
import { ProjectInvites } from "@/app/_components/platform/ProjectInvites";
import { ProjectsView } from "@/app/_components/platform/ProjectsView";
import { listCollaborationsFor, listInvitesFor } from "@/lib/platform/collaborators-data";
import { coreForPerson } from "@/lib/platform/core-box-data";
import { db } from "@/lib/platform/db";
import { gridItems, parseProjectsQuery, PROJECTS_PATH } from "@/lib/platform/projects-view";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "Projects - LOADOUT" };

export default async function ProjectsPage({ searchParams }: Readonly<{ searchParams: Promise<Record<string, string | string[] | undefined>> }>) {
  const viewer = await requireViewer();
  const { page } = parseProjectsQuery(await searchParams);
  const all = await db().project.findMany({
    where: { ownerId: viewer.id, ...NOT_ARCHIVED },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, title: true, description: true, track: true, status: true, repoUrl: true, submittedAt: true, statusChangedAt: true, approvedMinutes: true, rejectedAt: true },
  });
  const { items, paging } = gridItems(all, page);
  const shown = items.flatMap((item) => (item.kind === "project" ? [item.project] : []));
  // The uploaded covers of the projects on this page, newest first: the first one found for a project is the one it shows.
  const [covers, invites, joined, core] = await Promise.all([
    db().journalMedia.findMany({
      where: { projectId: { in: shown.map((project) => project.id) }, kind: "cover", deletedAt: null },
      orderBy: { createdAt: "desc" },
      select: { id: true, projectId: true, width: true, height: true },
    }),
    listInvitesFor(viewer.id),
    listCollaborationsFor(viewer.id),
    // The sidebar reads the same figure, once per request.
    coreForPerson(viewer.id),
  ]);

  return (
    <ProjectsView
      projects={shown.map((project) => ({ ...project, cover: covers.find((cover) => cover.projectId === project.id) }))}
      total={all.length}
      waitingHours={core.waitingHours}
      paging={paging}
      before={
        <>
          <ProjectInvites invites={invites} />
          {joined.length > 0 ? (
            <section className="pf-invites" aria-labelledby="pf-joined-h">
              <h2 id="pf-joined-h" className="pf-nt-h">Projects you collaborate on</h2>
              <ul>
                {joined.map((item) => (
                  <li key={item.projectId}>
                    <Link href={`${PROJECTS_PATH}/${item.projectId}`}>{item.projectTitle}</Link>
                    <span>{item.ownerHandle ?? "A builder"}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      }
    />
  );
}
