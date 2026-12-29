import Link from "next/link";
import { Status } from "@/components/ui/Status";
import { statusKeyFor } from "@/components/ui/statuses";
import { cardFoot } from "@/lib/platform/project-card";
import { profileProjectHref } from "@/lib/platform/profile-view";
import { parseStatus, phaseOf } from "@/lib/platform/project-status";
import { projectStatusLabel } from "@/lib/platform/projects";
import { projectHours } from "@/lib/platform/progress";
import { DESCRIPTION_MIN } from "@/lib/platform/ship-gate";
import { ApprovedStamp } from "./ApprovedStamp";
import { PinGlyph } from "./PinGlyph";
import { ProjectCover } from "./ProjectCover";

export type ProjectsGridCardData = { id: string; title: string; description: string | null; track: string | null; status: string; repoUrl: string | null; approvedMinutes: number; rejectedAt?: Date | null; pinned?: boolean; cover?: { id: string; width: number; height: number } | null };

// The one line under a card that says what comes next, from the project's own record. The fields are asked for in the ship gate's
// order. The full ship checks (journals, README, eligibility) run on the project page, not once per card.
function nextLine(project: ProjectsGridCardData): string {
  if (project.rejectedAt) return "Next: fix it and ship again";
  const phase = phaseOf(project.status);
  if (phase === "waiting") return "Waiting for a reviewer";
  if (phase === "decided") return parseStatus(project.status) === "approved" ? "Shipped" : "Ask support";
  if (parseStatus(project.status) === "needs-changes") return "Next: read the changes";
  if (!project.track) return "Next: pick a track";
  if ((project.description ?? "").trim().length < DESCRIPTION_MIN) return "Next: a longer description";
  if (!project.repoUrl?.trim()) return "Next: add a source link";
  return "Next: log work, then ship";
}

export function ProjectsGridCard({ project }: Readonly<{ project: ProjectsGridCardData }>) {
  const hours = projectHours(project);
  const titleId = `pf-sg-title-${project.id}`;
  const footId = `pf-sg-foot-${project.id}`;
  const statusKey = statusKeyFor(project.status);
  const approved = !project.rejectedAt && parseStatus(project.status) === "approved";
  return (
    <Link className="pf-sg-card pf-paper pf-boil" data-track={project.track ? project.track.toLowerCase() : undefined} data-approved={approved || undefined} href={profileProjectHref(true, project.id)} aria-labelledby={titleId} aria-describedby={footId}>
      <ProjectCover status={project.status} track={project.track} hours={hours} depth={false} badges={false} cover={project.cover} title={project.title} />
      {approved ? <ApprovedStamp /> : null}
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
          {project.rejectedAt ? <span>Rejected</span> : statusKey ? <Status status={statusKey} /> : <span>{projectStatusLabel(project.status)}</span>}
          <span className="pf-sg-track">{project.track ?? "Track not picked"}</span>
        </span>
        <span className="pf-sr" id={footId}>
          {cardFoot(hours)}
        </span>
        {project.description ? <span className="pf-sg-desc">{project.description}</span> : null}
        <span className="pf-sg-next">{nextLine(project)}</span>
        <span className="pf-sg-bottom" aria-hidden="true">
          <span className="pf-sg-time">
            <span className="pf-sg-hours">{hours.approved} H</span>
            <span className="pf-sg-unit">approved</span>
          </span>
          <span className="pf-sg-arrow">→</span>
        </span>
      </span>
    </Link>
  );
}
