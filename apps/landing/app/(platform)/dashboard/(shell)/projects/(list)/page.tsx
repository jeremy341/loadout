import { NOT_ARCHIVED } from "@/lib/platform/project-shelf";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { ProjectInvites } from "@/app/_components/platform/ProjectInvites";
import { NewProjectCard } from "@/app/_components/platform/NewProjectLink";
import { ProjectsEmpty } from "@/app/_components/platform/ProjectsEmpty";
import { ProjectsGridCard } from "@/app/_components/platform/ProjectsGridCard";
import "@/app/_components/platform/projects-list.css";
import { listCollaborationsFor, listInvitesFor } from "@/lib/platform/collaborators-data";
import { db } from "@/lib/platform/db";
import { gridItems, parseProjectsQuery, PROJECTS_PATH } from "@/lib/platform/projects-view";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "Projects - LOADOUT" };

const listHref = (page: number): string => (page > 1 ? `${PROJECTS_PATH}?page=${page}` : PROJECTS_PATH);

export default async function ProjectsPage({ searchParams }: Readonly<{ searchParams: Promise<Record<string, string | string[] | undefined>> }>) {
  const viewer = await requireViewer();
  const { page } = parseProjectsQuery(await searchParams);
  const all = await db().project.findMany({
    where: { ownerId: viewer.id, ...NOT_ARCHIVED },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, title: true, description: true, track: true, status: true, repoUrl: true, submittedAt: true, statusChangedAt: true, approvedMinutes: true, rejectedAt: true },
  });
  const { items, paging } = gridItems(all, page);
  // The uploaded covers of the projects on this page, newest first: the first one found for a project is the one it shows.
  const [covers, invites, joined] = await Promise.all([
    db().journalMedia.findMany({
      where: { projectId: { in: items.flatMap((item) => (item.kind === "project" ? [item.project.id] : [])) }, kind: "cover", deletedAt: null },
      orderBy: { createdAt: "desc" },
      select: { id: true, projectId: true, width: true, height: true },
    }),
    listInvitesFor(viewer.id),
    listCollaborationsFor(viewer.id),
  ]);

  return (
    <>
      <PageHeader title="Projects" lead="Every project you have started, newest first." />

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

      {all.length === 0 ? (
        <ProjectsEmpty />
      ) : (
        <>
          <ul className="pf-sg-grid">
            {items.map((item) =>
              item.kind === "new" ? null : (
                <li key={item.project.id}>
                  <ProjectsGridCard project={{ ...item.project, cover: covers.find((cover) => cover.projectId === item.project.id) }} />
                </li>
              ),
            )}
            {items.some((item) => item.kind === "new") ? (
              <li key="new">
                <NewProjectCard />
              </li>
            ) : null}
          </ul>

          {paging.pages > 1 ? (
            <nav className="pf-sg-pager" aria-label="Pages">
              {paging.page > 1 ? <Button href={listHref(paging.page - 1)} rel="prev">Previous</Button> : <span className="pf-sg-pager-gap" aria-hidden="true" />}
              <span className="pf-sg-pager-pos">Page {paging.page} of {paging.pages}</span>
              {paging.page < paging.pages ? <Button href={listHref(paging.page + 1)} rel="next">Next</Button> : <span className="pf-sg-pager-gap" aria-hidden="true" />}
            </nav>
          ) : null}
        </>
      )}
    </>
  );
}
