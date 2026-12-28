import { Status } from "@/components/ui/Status";
import { ProjectCover } from "./ProjectCover";
import "./projects.css";
import "./projects-list.css";

/** The shortest description a project can ship with (DESCRIPTION_MIN in lib/platform/ship-gate.ts, which is too big for this bundle). */
export const DESCRIPTION_SHIP_MIN = 40;

type Props = { title: string; description: string; track: string | null; repoUrl: string };

// What a new draft's card says comes next, in the same order as ProjectsGridCard.
function nextLine({ description, track, repoUrl }: Props): string {
  if (!track) return "Next: pick a track";
  if (description.trim().length < DESCRIPTION_SHIP_MIN) return "Next: a longer description";
  if (!repoUrl.trim()) return "Next: add a source link";
  return "Next: log work, then ship";
}

// The card this draft will have in the Projects list: the markup and stylesheet of ProjectsGridCard with a draft's status and no hours,
// but not a link. Keep the two in step. An empty name reads "untitled".
export function ProjectPreviewCard(props: Readonly<Props>) {
  const title = props.title.trim();
  const description = props.description.trim();
  const track = props.track || null;

  return (
    <div className="pf-sg-card pf-paper pf-wiz-preview" data-track={track?.toLowerCase()} data-testid="project-preview">
      <ProjectCover status="draft" track={track} hours={{ approved: 0, pending: 0 }} depth={false} badges={false} title={title} />
      <span className="pf-sg-body">
        <span className="pf-sg-title" data-empty={title ? undefined : "true"}>
          <span className="pf-sg-title-text">{title || "untitled"}</span>
        </span>
        <span className="pf-sg-meta">
          <Status status="draft" />
          <span className="pf-sg-track">{track ?? "Track not picked"}</span>
        </span>
        {description ? <span className="pf-sg-desc">{description}</span> : null}
        <span className="pf-sg-next">{nextLine(props)}</span>
        <span className="pf-sg-bottom" aria-hidden="true">
          <span className="pf-sg-time">
            <span className="pf-sg-hours">0 H</span>
            <span className="pf-sg-unit">approved</span>
          </span>
          <span className="pf-sg-arrow">→</span>
        </span>
      </span>
    </div>
  );
}
