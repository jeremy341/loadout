import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { formatHours } from "@/lib/platform/journal";
import { PROJECTS_PATH } from "@/lib/platform/projects-view";
import { NEW_PROJECT_HREF, NewProjectCard } from "./NewProjectLink";
import { ProjectsEmpty } from "./ProjectsEmpty";
import { ProjectsGridCard, type ProjectsGridCardData } from "./ProjectsGridCard";
import "./projects-list.css";

const listHref = (page: number): string => (page > 1 ? `${PROJECTS_PATH}?page=${page}` : PROJECTS_PATH);

function leadLine(total: number, waitingHours: number): string {
  if (total === 0) return "Everything you build here starts as a project.";
  const count = `${total} ${total === 1 ? "project" : "projects"}`;
  return waitingHours > 0 ? `${count}. ${formatHours(waitingHours)} waiting for review.` : `${count}, newest first.`;
}

// The Projects screen (.ulpi/design/platform-plates.md) as plain props: the page loads the rows, this draws them. `projects` is one
// page of the list and `total` counts all of them. `before` holds what comes ahead of the grid (invites, shared projects).
export function ProjectsView({
  projects,
  total,
  waitingHours = 0,
  paging = { page: 1, pages: 1 },
  before,
}: Readonly<{ projects: readonly ProjectsGridCardData[]; total: number; waitingHours?: number; paging?: { page: number; pages: number }; before?: ReactNode }>) {
  return (
    <>
      <PageHeader
        art="tracks"
        className="pf-sg-head"
        title="Projects"
        lead={leadLine(total, waitingHours)}
        // With no project yet the empty state holds the one filled button.
        action={
          total > 0 ? (
            <Button variant="primary" href={NEW_PROJECT_HREF}>
              <span><span aria-hidden="true">+ </span>New<span className="pf-sg-wide"> project</span></span>
            </Button>
          ) : null
        }
      />

      {before}

      {total === 0 ? (
        <ProjectsEmpty />
      ) : (
        <section aria-labelledby="pf-sg-h">
          <div className="pf-sg-line">
            <h2 id="pf-sg-h">Your projects</h2>
            <span className="pf-sg-hatch" aria-hidden="true" />
            <p className="pf-sg-count">{total}<span className="pf-sr"> in all</span></p>
          </div>
          <ul className="pf-sg-grid">
            {projects.map((project) => (
              <li key={project.id}>
                <ProjectsGridCard project={project} />
              </li>
            ))}
            <li key="new" className="pf-sg-new">
              <NewProjectCard />
            </li>
          </ul>

          {paging.pages > 1 ? (
            <nav className="pf-sg-pager" aria-label="Pages">
              {paging.page > 1 ? <Button href={listHref(paging.page - 1)} rel="prev">Previous</Button> : <span className="pf-sg-pager-gap" aria-hidden="true" />}
              <span className="pf-sg-pager-pos">Page {paging.page} of {paging.pages}</span>
              {paging.page < paging.pages ? <Button href={listHref(paging.page + 1)} rel="next">Next</Button> : <span className="pf-sg-pager-gap" aria-hidden="true" />}
            </nav>
          ) : null}
        </section>
      )}
    </>
  );
}
