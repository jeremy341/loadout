import Link from "next/link";
import { Status } from "@/components/ui/Status";
import { statusKeyFor } from "@/components/ui/statuses";
import { cardFoot } from "@/lib/platform/project-card";
import { profileProjectHref } from "@/lib/platform/profile-view";
import { projectStatusLabel } from "@/lib/platform/projects";
import { formatDepth, projectHours } from "@/lib/platform/progress";
import { PinGlyph } from "./PinGlyph";
import { ProjectCover } from "./ProjectCover";

export type ProjectsGridCardData = { id: string; title: string; description: string | null; track: string | null; status: string; approvedMinutes: number; pinned?: boolean };

export function ProjectsGridCard({ project }: Readonly<{ project: ProjectsGridCardData }>) {
  const hours = projectHours(project);
  const titleId = `pf-sg-title-${project.id}`;
  const footId = `pf-sg-foot-${project.id}`;
  const statusKey = statusKeyFor(project.status);
  return (
    <Link className="pf-sg-card pf-paper" data-track={project.track ? project.track.toLowerCase() : undefined} href={profileProjectHref(true, project.id)} aria-labelledby={titleId} aria-describedby={footId}>
      <ProjectCover status={project.status} track={project.track} hours={hours} depth={false} badges={false} title={project.title} />
      <span className="pf-sg-body">
        <span className="pf-sg-title" id={titleId}>
          {project.pinned ? (
            <span className="pf-sg-pin" aria-hidden="true">
              <PinGlyph size={14} />
            </span>
          ) : null}
          <span className="pf-sg-title-text">{project.title}</span>
        </span>
        <span className="pf-sg-meta">
          {statusKey ? <Status status={statusKey} /> : <span>{projectStatusLabel(project.status)}</span>}
          <span className="pf-sg-track">{project.track ?? "Track not picked"}</span>
        </span>
        <span className="pf-sr" id={footId}>
          {cardFoot(hours)}
        </span>
        {project.description ? <span className="pf-sg-desc">{project.description}</span> : null}
        <span className="pf-sg-bottom" aria-hidden="true">
          <span className="pf-sg-depth">
            <span className="pf-sg-hours">{formatDepth(hours.approved)}</span>
            <span className="pf-sg-deep">deep</span>
          </span>
          <span className="pf-sg-arrow">→</span>
        </span>
      </span>
    </Link>
  );
}
