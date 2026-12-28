import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";
import type { ProjectCodingTime } from "@/lib/platform/hackatime/data";
import { MAX_PINNED, normalizeStatus } from "@/lib/platform/profile";
import type { Hours } from "@/lib/platform/progress";
import { CollaboratorsBlock } from "./CollaboratorsBlock";
import { CoverUpload } from "./CoverUpload";
import { DeleteProject } from "./DeleteProject";
import { EditSection } from "./EditSection";
import { HackatimePicker } from "./HackatimePicker";
import { ProjectCover } from "./ProjectCover";
import { ProjectSettingsForm, type EditableProject } from "./ProjectSettingsForm";
import { PinSetting } from "./ProjectVisibilityControls";
import "./project-page.css";
import "./project-stasis.css";
import "./project-show.css";

export type ProjectEditViewProps = Readonly<{
  project: EditableProject;
  // The project can still be changed.
  open: boolean;
  uploadsOn: boolean;
  hours: Hours;
  cover: { id: string; width: number; height: number } | null;
  coding: ProjectCodingTime;
  collaborators: { handle: string; status: string }[];
  pinned: boolean;
  pinnedCount: number;
  // Why the project can't be deleted, or null when it can.
  deleteRefusal: string | null;
}>;

// Edit, its own page at ?tab=settings, as plain props: one part per ruled row, its name on the left and its controls on the right.
export function ProjectEditView({ project, open, uploadsOn, hours, cover, coding, collaborators, pinned, pinnedCount, deleteRefusal }: ProjectEditViewProps) {
  // The cover control only shows while it can change or when there is a picture; a locked project with none has nothing to show.
  const showCover = cover !== null || open;
  const showHackatime = project.track !== "Hardware" || coding.projects.length > 0;

  return (
    <div className="pf-column pf-wb pf-edit-page" data-testid="project-edit">
      <Link className="pf-show-back" href={`/dashboard/projects/${project.id}`}>← Back to {project.title}</Link>
      <PageHeader title="Edit project" />
      <EditSection title="Project details">
        <ProjectSettingsForm project={project} />
      </EditSection>
      {showHackatime ? (
        <EditSection title="Hackatime projects" note={coding.sample ? <span className="pf-column-tag">Sample data</span> : null}>
          <HackatimePicker key={coding.projects.filter((row) => row.here).map((row) => row.name).join()} projectId={project.id} data={coding} open={open} approved={hours.approved > 0} />
        </EditSection>
      ) : null}
      {showCover ? (
        <div id="project-image">
          <EditSection title="Cover image">
            <div className="pf-op-cover" data-cover={cover ? "image" : "none"}>
              <ProjectCover status={project.status} track={project.track} hours={hours} large depth={false} badges={false} cover={cover} title={project.title} />
            </div>
            {uploadsOn ? (
              <CoverUpload projectId={project.id} title={project.title} enabled cover={cover} locked={!open} />
            ) : (
              <p className="pf-muted">Cover upload is off on this site for now, because file storage is not turned on.</p>
            )}
          </EditSection>
        </div>
      ) : null}
      <EditSection title="Collaborators">
        <CollaboratorsBlock projectId={project.id} collaborators={collaborators} />
      </EditSection>
      <EditSection title="Profile visibility">
        <PinSetting id={project.id} title={project.title} status={normalizeStatus(project.status)} pinned={pinned} pinnedCount={pinnedCount} max={MAX_PINNED} />
      </EditSection>
      <EditSection title="Danger zone" tone="error">
        {deleteRefusal ? <p className="pf-muted">{deleteRefusal}</p> : <DeleteProject id={project.id} title={project.title} />}
      </EditSection>
    </div>
  );
}
