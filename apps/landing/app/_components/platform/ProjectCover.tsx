import { stageView } from "@/lib/platform/project-stage";
import { projectStatusLabel } from "@/lib/platform/projects";
import type { Hours } from "@/lib/platform/progress";
import { mediaUrl } from "@/lib/platform/media-url";
import { CoverArt } from "./CoverArt";
import { DepthValue } from "./DepthValue";
import "./page-polish.css";

// The cover of a project: the picture, a status badge, a track badge and the depth chip. Depth is the project's approved hours in
// metres, 1 M per hour. Used on the card and on the project page. With a cover (the owner's uploaded 16:9 image) the picture fills
// the box; without one the notebook drawing (CoverArt) does, led by the project's first letter, with one cell along the foot for
// each stage it has reached. The status is always written in words beside the cover, so the cells are decoration.
export function ProjectCover({
  status,
  track,
  hours,
  large = false,
  depth = true,
  badges = true,
  cover = null,
  title = "",
  initial = "",
}: Readonly<{ status: string; track: string | null; hours: Hours; large?: boolean; depth?: boolean; badges?: boolean; cover?: { id: string; width: number; height: number } | null; title?: string; initial?: string }>) {
  const letter = initial || (Array.from(title.trim())[0]?.toUpperCase() ?? "");
  const stage = stageView(status);
  const reached = stage.outcome ? stage.steps.length : stage.steps.findIndex((step) => step.state === "active") + 1;
  return (
    <div className={large ? "pf-project-cover pf-project-cover-lg" : "pf-project-cover"} data-track={track ? track.toLowerCase() : undefined}>
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="pf-project-cover-img" src={mediaUrl(cover.id)} alt={title ? `Cover of ${title}` : ""} width={cover.width} height={cover.height} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
      ) : (
        <>
          <CoverArt track={track} title={title} initial={letter} />
          <span className="pf-cover-stage" data-tone={stage.outcome ?? undefined} aria-hidden="true">
            {stage.steps.map((step, index) => (
              <i key={step.label} data-on={index < reached ? "true" : undefined} />
            ))}
          </span>
        </>
      )}
      <span className="pf-screen" aria-hidden="true" />
      {badges ? <span className="pf-badge pf-badge-status">{projectStatusLabel(status)}</span> : null}
      {badges && track ? <span className="pf-badge pf-badge-track">{track}</span> : null}
      {depth ? (
        <span className="pf-core-depth">
          <DepthValue hours={hours} />
        </span>
      ) : null}
    </div>
  );
}
