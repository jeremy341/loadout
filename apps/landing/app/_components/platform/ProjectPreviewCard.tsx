import { PROJECT_DESCRIPTION_MAX } from "@/lib/platform/projects";
import { ProjectCover } from "./ProjectCover";
import "./projects.css";

// The project card as the grid draws it, but not a link, fed with the wizard's draft. An empty title reads "untitled". It is
// still: the card shows what the project will look like, it does not move.
export function ProjectPreviewCard({ title, description, track }: Readonly<{ title: string; description: string; track: string | null }>) {
  const text = description.trim();

  return (
    <div className="pf-card pf-project-card pf-projects-card pf-wiz-preview pf-paper" data-testid="project-preview">
      <ProjectCover status="draft" track={track || null} hours={{ approved: 0, pending: 0 }} />
      <span className="pf-project-body">
        <span className="pf-projects-title" data-empty={title.trim() ? undefined : "true"}>{title.trim() || "untitled"}</span>
        <span className={text ? "pf-card-text pf-clamp" : "pf-card-text pf-clamp pf-muted"}>
          {(text || "No description yet.").slice(0, PROJECT_DESCRIPTION_MAX)}
        </span>
      </span>
    </div>
  );
}
