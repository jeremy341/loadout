import Link from "next/link";
import type { ProfileProjectRow } from "@/lib/platform/profile-data";
import { EXPLORE_PAGE_SIZE } from "@/lib/platform/explore";
import { projectCardModel } from "@/lib/platform/project-card";
import { projectHours } from "@/lib/platform/progress";
import { EmptyState } from "@/components/ui/EmptyState";
import { SectionLine } from "./SectionLine";
import { PinGlyph } from "./PinGlyph";
import { ProjectCover } from "./ProjectCover";
import "./profile.css";
import "./project-card.css";

// A builder's projects as a grid of one, two or three columns. The whole card is one link whose name is the project title: the owner
// opens the workspace page, a visitor the public page. One plain-text tag per fact (lib/platform/project-card.ts): the track, and the
// stage only when the project is not approved. The foot is one line of hours (visitors see approved and pending hours, never Ore).
// A pinned project sorts first and carries one pin mark beside its title. `limit` cuts the list for the Overview, with a link to all.
export function ProfileProjects({ rows, own, limit, allHref }: Readonly<{ rows: ProfileProjectRow[]; own: boolean; limit?: number; allHref?: string }>) {
  const shown = rows.slice(0, Math.min(limit ?? EXPLORE_PAGE_SIZE, EXPLORE_PAGE_SIZE));
  return (
    <section className="pf-pr-section" aria-labelledby="projects-heading">
      <SectionLine id="projects-heading" title="Projects" count={<>{rows.length}<span className="pf-sr"> in all</span></>} />
      {rows.length === 0 ? (
        <EmptyState title="No projects yet" action={own ? <Link href="/dashboard/projects/new">Start a project</Link> : undefined}>
          {own ? "Projects you start show up here." : "This builder has not started a project."}
        </EmptyState>
      ) : (
        <>
          <ul className="pf-sp-grid">
            {shown.map((row) => {
              const hours = projectHours(row);
              const card = projectCardModel({ id: row.id, track: row.track, status: row.status, hours, own });
              const titleId = `pf-sp-title-${row.id}`;
              const footId = `pf-sp-foot-${row.id}`;
              return (
                <li key={row.id}>
                  <Link className="pf-sp-project pf-paper" href={card.href} aria-labelledby={titleId} aria-describedby={footId}>
                    <ProjectCover status={row.status} track={row.track} hours={hours} depth={false} badges={false} title={row.title} initial={Array.from(row.title.trim())[0]?.toUpperCase() ?? ""} />
                    <span className="pf-sp-project-body">
                      <span className="pf-sp-project-title" id={titleId}>
                        {row.pinned ? (
                          <span className="pf-sp-pin" data-testid="pinned-tag" aria-hidden="true">
                            <PinGlyph size={14} />
                          </span>
                        ) : null}
                        {row.title}
                      </span>
                      {row.description ? <span className="pf-sp-project-text">{row.description}</span> : null}
                      {card.tags.length > 0 ? (
                        <span className="pf-sp-tags">
                          {card.tags.map((tag) => (
                            <span key={tag} className="pf-sp-tag">
                              {tag}
                            </span>
                          ))}
                        </span>
                      ) : null}
                      <span className="pf-sp-foot" id={footId}>{card.foot}</span>
                    </span>
                    <span className="pf-sp-arrow" aria-hidden="true">→</span>
                  </Link>
                </li>
              );
            })}
          </ul>
          {allHref && rows.length > shown.length ? (
            <p className="pf-pr-more">
              <Link href={allHref}>All {rows.length} projects</Link>
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
