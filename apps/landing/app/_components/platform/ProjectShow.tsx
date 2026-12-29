import type { ReactNode } from "react";
import Link from "next/link";
import { SubmissionStamp } from "@/components/effects/stamp/SubmissionStamp";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { PageHeader } from "@/components/ui/PageHeader";
import type { JournalRow } from "@/lib/platform/journal-data";
import type { MediaPhoto } from "@/lib/platform/media-data";
import { normalizeStatus } from "@/lib/platform/profile";
import { projectTabHref, type ProjectTabKey } from "@/lib/platform/project-tabs";
import { projectStatusLabel } from "@/lib/platform/projects";
import { ApprovedStamp } from "./ApprovedStamp";
import { BackLink } from "./BackLink";
import { ProjectCover } from "./ProjectCover";
import { ProjectJournal } from "./ProjectJournal";
import { ProjectLoadout } from "./ProjectLoadout";
import { ProjectTabs, type ProjectTabItem } from "./ProjectTabs";
import "./project-page.css";
import "./project-stasis.css";
import "./project-show.css";

export type ProjectShowProps = Readonly<{
  project: { id: string; title: string; description: string | null; track: string | null; status: string; repoUrl: string | null; demoUrl: string | null; rejectedAt: Date | null; rejectReason: string | null };
  cover: { id: string; width: number; height: number } | null;
  // logged: the journal plus tracked time. journal: the journal alone. sample: the tracked part is made up.
  hours: { logged: number; journal: number; approved: number; sample: boolean };
  // The one ship button: its words, whether it is what comes next (then it is the filled one), and the stamp once submitted.
  ship: { label: string; next: boolean; stamp: boolean };
  // The journal can be written to.
  open: boolean;
  entries: JournalRow[];
  photos: Record<string, MediaPhoto[]>;
  equipped: { id: string; title: string; status: string }[];
  slotsClosed: boolean;
  collaborators: { handle: string; status: string }[];
  tab: ProjectTabKey;
  // What the other tabs hold. They load their own data, so the page builds them. No hardware panel, no Hardware tab.
  panels: { hardware: ReactNode | null; toolbelt: ReactNode };
  justCreated?: boolean;
}>;

// The owner's project page as plain props (.ulpi/design/platform-layout-home-project-shop.md): the page header with its actions, the
// cover beside the hours and what the project carries (ProjectLoadout), then the journal. The page checks access and loads the data;
// this only draws it.
export function ProjectShow({ project, cover, hours, ship, open, entries, photos, equipped, slotsClosed, collaborators, tab, panels, justCreated = false }: ProjectShowProps) {
  const base = `/dashboard/projects/${project.id}`;
  const status = normalizeStatus(project.status);
  // A rejection takes the status' place: never "In review" next to "Rejected".
  const statusLabel = project.rejectedAt && status !== "banned" ? "Rejected" : projectStatusLabel(project.status);
  const track = project.track?.toLowerCase();
  const hardware = panels.hardware !== null;

  const items: ProjectTabItem<ProjectTabKey>[] = [
    {
      key: "journal",
      label: "Journal",
      panel: (
        <section className="pf-wb-journal" aria-label="Journal entries">
          <ProjectJournal projectId={project.id} entries={entries} photos={photos} totalHours={hours.journal} open={open} rejected={Boolean(project.rejectedAt)} />
        </section>
      ),
    },
    ...(hardware ? [{ key: "hardware" as const, label: "Hardware", panel: panels.hardware }] : []),
    { key: "toolbelt", label: "Toolbelt", panel: panels.toolbelt },
  ];

  return (
    <div className="pf-column pf-wb pf-show" data-track={track}>
      <BackLink href="/dashboard/projects">Back to Projects</BackLink>
      <PageHeader
        className="pf-show-head"
        title={project.title}
        lead={
          <span className="pf-op-meta">
            {project.track ? (
              <Link className="pf-column-tag" href={`/dashboard/tracks/${track}`}>
                <span className="pf-wb-swatch" aria-hidden="true" />
                {project.track}
              </Link>
            ) : (
              <span className="pf-column-tag">Track not picked</span>
            )}
            <span aria-hidden="true">·</span>
            <span className="pf-column-pill" data-status={status}>{statusLabel}</span>
          </span>
        }
        action={
          <div className="pf-show-actions" id="ship">
            {open ? <Button variant={ship.next ? undefined : "primary"} href={`${base}/journal/new`}>New journal entry</Button> : null}
            <Button variant={ship.next ? "primary" : undefined} href={`${base}/ship`}>{ship.label}</Button>
            <Button href={projectTabHref(base, "settings")}>Edit</Button>
            {ship.stamp ? <SubmissionStamp arrivalProjectId={project.id} /> : null}
          </div>
        }
      />

      {justCreated ? (
        <Callout tone="success" className="pf-show-note">
          <p role="status">Project created. Write your first journal entry when you start work.</p>
        </Callout>
      ) : null}

      {project.rejectedAt ? (
        <Callout tone="error" title="Rejected" className="pf-show-note">
          <p>{project.rejectReason ?? "A reviewer rejected this project."}</p>
          <p>{open ? "You can fix it and ship it again." : "You can fix your code or demo and ship it again from the Ship page. The journal and project details stay locked."}</p>
        </Callout>
      ) : null}

      <div className="pf-show-top">
        <div className="pf-wb-cover pf-paper">
          <div className="pf-op-cover" data-cover={cover ? "image" : "none"}>
            <ProjectCover status={project.status} track={project.track} hours={{ approved: hours.approved, pending: 0 }} large depth={false} badges={false} cover={cover} title={project.title} />
          </div>
          {!project.rejectedAt && status === "approved" ? <ApprovedStamp /> : null}
        </div>

        <div className="pf-show-side">
          <section aria-labelledby="pf-op-desc-title">
            <h2 id="pf-op-desc-title" className="pf-sr">Description</h2>
            <p className={project.description ? "pf-op-desc" : "pf-op-desc pf-op-muted"}>{project.description ?? "No description yet."}</p>
          </section>
          <dl className="pf-show-facts pf-plate">
            <div>
              <dt>Hours logged{hours.sample ? " (sample data)" : ""}</dt>
              {/* One total: tracked Hackatime time plus what the journal adds on top of it. */}
              <dd className="pf-z-figure" data-size="md" data-testid="project-hours">{Math.round(hours.logged * 100) / 100} H</dd>
            </div>
            <div>
              <dt>Hours approved</dt>
              <dd className="pf-z-figure" data-size="md">{hours.approved} H</dd>
            </div>
          </dl>
          <ProjectLoadout base={base} repoUrl={project.repoUrl} demoUrl={project.demoUrl} equipped={equipped} slotsClosed={slotsClosed} collaborators={collaborators} hardware={hardware} open={open} />
        </div>
      </div>

      <ProjectTabs<ProjectTabKey> items={items} initial={tab} base={base} defaultKey="journal" label="Project sections" idPrefix="pf-project" />
    </div>
  );
}
