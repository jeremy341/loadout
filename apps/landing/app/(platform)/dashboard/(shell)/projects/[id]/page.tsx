import { NOT_ARCHIVED } from "@/lib/platform/project-shelf";
import type { Metadata } from "next";
import { shipSources } from "@/lib/platform/ship-sources";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProjectExpedition } from "@/app/_components/platform/expeditions/ProjectExpedition";
import { CollaboratorProject } from "@/app/_components/platform/CollaboratorProject";
import { EditSection } from "@/app/_components/platform/EditSection";
import { HackatimePicker } from "@/app/_components/platform/HackatimePicker";
import { CollaboratorsBlock } from "@/app/_components/platform/CollaboratorsBlock";
import { DeleteProject } from "@/app/_components/platform/DeleteProject";
import { LapsePanel } from "@/app/_components/platform/LapsePanel";
import { HardwareFunding } from "@/app/_components/platform/HardwareFunding";
import { CoverUpload } from "@/app/_components/platform/CoverUpload";
import { ProjectJournal } from "@/app/_components/platform/ProjectJournal";
import { PinSetting } from "@/app/_components/platform/ProjectVisibilityControls";
import { ProjectTabLink, ProjectTabs, type ProjectTabItem } from "@/app/_components/platform/ProjectTabs";
import { SubmissionStamp } from "@/components/effects/stamp/SubmissionStamp";
import { ProjectCover } from "@/app/_components/platform/ProjectCover";
import { ProjectSettingsForm } from "@/app/_components/platform/ProjectSettingsForm";
import { Button } from "@/components/ui/Button";
import { Panel } from "@/components/ui/Panel";
import { ToolbeltSection } from "@/app/_components/platform/ToolbeltSection";
import { ToolbeltUsers } from "@/app/_components/platform/ToolbeltUsers";
import "@/app/_components/platform/project-page.css";
import "@/app/_components/platform/project-stasis.css";
import "@/app/_components/platform/page-tops.css";
import "@/app/_components/platform/project-show.css";
import { db } from "@/lib/platform/db";
import { projectCodingTime } from "@/lib/platform/hackatime/data";
import { searchEquippableTools } from "@/lib/platform/discover-data";
import { eligibilityRefusal } from "@/lib/platform/eligibility-gate";
import { journalOpen } from "@/lib/platform/journal";
import { journalStats, listJournal } from "@/lib/platform/journal-data";
import { coverOf, photosByEntry, shipJournals } from "@/lib/platform/media-data";
import { pendingTracked, trackedShipJournals } from "@/lib/platform/tracked-time";
import { uploadsEnabled } from "@/lib/platform/uploads";
import { listUsersOfTool, listUsesForProject } from "@/lib/platform/profile-data";
import { normalizeStatus } from "@/lib/platform/profile";
import { projectHours } from "@/lib/platform/progress";
import { listCollaborators } from "@/lib/platform/collaborators-data";
import { parseProjectTab, projectTabHref, shipChecksLeft, tabFor, type ProjectTabKey } from "@/lib/platform/project-tabs";
import { MAX_PINNED } from "@/lib/platform/profile";
import { projectStatusLabel } from "@/lib/platform/projects";
import { requireViewer } from "@/lib/platform/session";
import { HELD_MESSAGE } from "@/lib/platform/ship";
import { checkShip, firstTriggerBlocker, shipsAgain } from "@/lib/platform/ship-gate";
import { TOOLBELT_USERS_MAX } from "@/lib/platform/toolbelt-ui";
import { activeUses, EQUIP_STATUSES, TOOLBELT_MAX_PER_PROJECT } from "@/lib/platform/toolbelt";

export const metadata: Metadata = { title: "Project - LOADOUT" };


export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireViewer();
  const { id } = await params;
  // The creation wizard sends the builder here with ?created=1 once, for one welcome line.
  const query = await searchParams;
  const justCreated = query.created === "1";
  const askedTab = parseProjectTab(query.tab);
  const project = await db().project.findFirst({ where: { id, ownerId: viewer.id, ...NOT_ARCHIVED }, include: { owner: { select: { handle: true } } } });
  // Not the owner: a collaborator gets their own view here, anyone else a 404.
  if (!project) return (await CollaboratorProject({ id, viewerId: viewer.id })) ?? notFound();

  const hours = projectHours(project);
  const status = normalizeStatus(project.status);
  const hardware = project.track === "Hardware";
  const tab = tabFor(askedTab, hardware);
  const open = journalOpen(status);
  const uploadsOn = uploadsEnabled();
  // Every read below is scoped to this project or this builder and none depends on another, so they run together.
  const [entries, stats, cover, collaborators, tracked, refusal, sources, uses, users, blockRows, pinnedCount, coding] = await Promise.all([
    listJournal(project.id),
    journalStats(project.id),
    coverOf(project.id),
    listCollaborators(project.id, viewer.id),
    pendingTracked(db(), project, new Date()),
    eligibilityRefusal(viewer),
    shipSources(project),
    listUsesForProject(project.id),
    listUsersOfTool(project.id, viewer.id),
    db().toolbeltBlock.findMany({ where: { makerId: viewer.id }, select: { blockedId: true } }),
    db().project.count({ where: { ownerId: viewer.id, pinned: true, ...NOT_ARCHIVED } }),
    projectCodingTime(viewer.id, project.id),
  ]);
  const [photos, journals] = await Promise.all([photosByEntry(entries.map((entry) => entry.id)), shipJournals(entries)]);
  // The 8 hour rule is a warning while the builder works and a blocker only at submit (checkShip).
  const ship = checkShip(project, [...journals, ...trackedShipJournals(tracked)], new Date(), {
    uploadsOn,
    eligibilityRefusal: refusal,
    priorApprovedMinutes: project.approvedMinutes,
    ...sources,
  });
  const trigger = firstTriggerBlocker(ship);

  // Toolbelt: the uses this project equips, the saved tools it could equip next, and (for a maker) who equipped it.
  const canEquipMore = EQUIP_STATUSES.includes(status) && activeUses(uses).length < TOOLBELT_MAX_PER_PROJECT;
  const savedTools = canEquipMore
    ? (await searchEquippableTools(viewer.id, project.id, "", { limit: 30 })).rows
        .filter((row) => row.saved)
        .slice(0, 3)
        .map(({ equip, ...row }) => {
          void equip;
          return row;
        })
    : [];
  const blocked = new Set(blockRows.map((row) => row.blockedId));
  const showMakerView = (status === "approved" && Boolean(project.repoUrl)) || users.length > 0;

  const shipLeft = shipChecksLeft(ship.items);
  // A rejected project can be shipped again from where it stands, so the ship control treats it as not yet shipped.
  const again = shipsAgain(project);
  const shipStatus = again ? "draft" : status;
  const canShip = open || again;
  // The one ship button: how many checks are left, or that it is ready. It is the filled button only when shipping is what comes next.
  const shipNext = shipStatus === "needs-changes" || (canShip && trigger === null);
  const shipLabel = shipStatus === "needs-changes" ? "See what to change" : !canShip ? "View ship status" : shipLeft > 0 ? `Ship · ${shipLeft} left` : "Review and ship";
  // Same unit as the approved hours beside it: a number and H, hundredths at most.
  const loggedHours = Number.isInteger(stats.hours) ? stats.hours : Math.round(stats.hours * 100) / 100;
  // The cover control only shows while it can change or when there is a picture; a locked project with none has nothing to show.
  const showCover = cover !== null || journalOpen(project.status);
  const base = `/dashboard/projects/${project.id}`;

  // A rejection takes the status' place: never "In review" next to "Rejected".
  const statusLabel = project.rejectedAt && status !== "banned" ? "Rejected" : projectStatusLabel(project.status);
  const journalNewHref = `${base}/journal/new`;
  const track = project.track?.toLowerCase();
  // Toolbelt in one line for the row under the cover: what is equipped and how many slots are left.
  const equipped = activeUses(uses);
  const freeSlots = Math.max(0, TOOLBELT_MAX_PER_PROJECT - equipped.length);
  const slotsClosed = !EQUIP_STATUSES.includes(status);

  // Edit is its own page at ?tab=settings, so every link that asks for a setting still lands on it.
  if (askedTab === "settings") {
    return (
      <div className="pf-column pf-wb pf-edit-page" data-testid="project-edit">
        <header>
          <Link className="pf-show-back" href={base}>← Back to {project.title}</Link>
          <h1 className="pf-z-title pf-op-title">Edit project</h1>
        </header>
        <EditSection title="Project details">
          <ProjectSettingsForm project={{ id: project.id, title: project.title, description: project.description, capabilityStatement: project.capabilityStatement, openSourceLicense: project.openSourceLicense, track: project.track, status: project.status, repoUrl: project.repoUrl, demoUrl: project.demoUrl }} />
        </EditSection>
        {hardware && coding.projects.length === 0 ? null : (
          <EditSection title="Hackatime projects" note={coding.sample ? <span className="pf-column-tag">Sample data</span> : null}>
            <HackatimePicker key={coding.projects.filter((row) => row.here).map((row) => row.name).join()} projectId={project.id} data={coding} open={open} approved={project.approvedMinutes > 0} />
          </EditSection>
        )}
        {showCover ? (
          <div id="project-image">
            <EditSection title="Cover image">
              <div className="pf-op-cover" data-cover={cover ? "image" : "none"}>
                <ProjectCover status={project.status} track={project.track} hours={hours} large depth={false} badges={false} cover={cover} title={project.title} />
              </div>
              {uploadsOn ? (
                <CoverUpload projectId={project.id} title={project.title} enabled cover={cover} locked={!journalOpen(project.status)} />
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
          <PinSetting id={project.id} title={project.title} status={status} pinned={project.pinned} pinnedCount={pinnedCount} max={MAX_PINNED} />
        </EditSection>
        <EditSection title="Danger zone" tone="error">
          {project.heldAt ? (
            <p className="pf-muted">{HELD_MESSAGE}</p>
          ) : project.approvedMinutes > 0 ? (
            <p className="pf-muted">This project has approved hours, so it can&apos;t be deleted.</p>
          ) : (
            <DeleteProject id={project.id} title={project.title} />
          )}
        </EditSection>
      </div>
    );
  }

  const items: ProjectTabItem<ProjectTabKey>[] = [
    {
      key: "journal",
      label: "Journal",
      panel: (
        <section className="pf-wb-journal" aria-label="Journal entries">
          <ProjectJournal projectId={project.id} entries={entries} photos={photos} totalHours={stats.hours} open={open} rejected={Boolean(project.rejectedAt)} />
        </section>
      ),
    },
    ...(hardware
      ? [{
          key: "hardware" as const,
          label: "Hardware",
          panel: (
            <div className="pf-wb-pair">
              <Panel title="Timelapse evidence" className="pf-op-tab-panel">
                <LapsePanel />
              </Panel>
              <Panel title="Hardware costs" className="pf-op-tab-panel">
                <HardwareFunding />
              </Panel>
            </div>
          ),
        }]
      : []),
    {
      key: "toolbelt",
      label: "Toolbelt",
      panel: (
        <>
          <Panel title="Project tool access" className="pf-op-tab-panel">
            <ToolbeltSection
              projectId={project.id}
              projectStatus={project.status}
              uses={uses.map((use) => ({ id: use.id, status: use.status, note: use.note, tool: use.tool }))}
              savedTools={savedTools}
              hours={hours}
            />
          </Panel>
          <div className="pf-paper pf-op-expedition">
            <ProjectExpedition projectId={project.id} />
          </div>
          {showMakerView ? (
            <Panel title="Builders using this project" className="pf-op-tab-panel">
              <ToolbeltUsers
                total={users.length}
                rows={users.slice(0, TOOLBELT_USERS_MAX).map((row) => ({
                  id: row.id,
                  userId: row.userId,
                  userHandle: row.userHandle,
                  status: row.status,
                  note: row.note,
                  blocked: blocked.has(row.userId),
                  project: row.project,
                }))}
              />
            </Panel>
          ) : null}
        </>
      ),
    },
  ];

  return (
    <div className="pf-column pf-wb">
      {justCreated ? (
        <Panel title="Project created" tone="success" className="pf-op-created">
          <p role="status">Project created. Write your first journal entry when you start work.</p>
        </Panel>
      ) : null}

      {project.rejectedAt ? (
        <Panel title="Rejected" tone="error" className="pf-op-created">
          <p>{project.rejectReason ?? "A reviewer rejected this project."}</p>
          <p>{open ? "You can fix it and ship it again." : "You can fix your code or demo and ship it again from the Ship tab. The journal and project details stay locked."}</p>
        </Panel>
      ) : null}

      <div className="pf-show" data-track={track}>
        <div className="pf-wb-cover pf-paper">
          <div className="pf-op-cover" data-cover={cover ? "image" : "none"}>
            <ProjectCover status={project.status} track={project.track} hours={hours} large depth={false} badges={false} cover={cover} title={project.title} />
          </div>
        </div>

        <header className="pf-wb-head">
          <Link className="pf-show-back" href="/dashboard/projects">← Projects</Link>
          <h1 className="pf-z-title pf-op-title" data-long={project.title.length > 40 ? "true" : undefined}>{project.title}</h1>
          <section aria-labelledby="pf-op-desc-title">
            <h2 id="pf-op-desc-title" className="pf-sr">Description</h2>
            <p className={project.description ? "pf-op-desc" : "pf-op-desc pf-op-muted"}>{project.description ?? "No description yet."}</p>
          </section>
          <p className="pf-op-meta">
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
            <span aria-hidden="true">·</span>
            {/* One total: tracked Hackatime time plus what the journal adds on top of it. */}
            <span data-testid="project-hours">{Math.round((loggedHours + coding.totalHours) * 100) / 100} H logged{coding.sample ? " (sample data)" : ""}</span>
            <span aria-hidden="true">·</span>
            <span>{hours.approved} H approved</span>
          </p>
          <div className="pf-show-actions" id="ship">
            {open ? <Button variant={shipNext ? undefined : "primary"} href={journalNewHref}>New journal entry</Button> : null}
            <Button variant={shipNext ? "primary" : undefined} href={`${base}/ship`}>{shipLabel}</Button>
            <Button href={projectTabHref(base, "settings")}>Edit</Button>
            {shipStatus === "submitted" ? <SubmissionStamp arrivalProjectId={project.id} /> : null}
          </div>
        </header>

        <div className="pf-show-row">
          <p className="pf-show-links">
            {project.repoUrl ? <a href={project.repoUrl} target="_blank" rel="noopener noreferrer">Source</a> : null}
            {project.demoUrl ? <a href={project.demoUrl} target="_blank" rel="noopener noreferrer">Demo</a> : null}
            {!project.repoUrl && !project.demoUrl ? <span className="pf-op-muted">No links yet</span> : null}
            {hardware ? <ProjectTabLink tab="hardware" href={projectTabHref(base, "hardware")}>Hardware</ProjectTabLink> : null}
          </p>
          <p>
            <ProjectTabLink tab="toolbelt" href={projectTabHref(base, "toolbelt")}>Toolbelt</ProjectTabLink>:{" "}
            {equipped.length === 0 ? <span className="pf-op-muted">nothing equipped</span> : equipped.map((use, index) => (
              <span key={use.id}>
                {index > 0 ? ", " : null}
                {use.tool.title}
                {use.status === "confirmed" ? null : <span className="pf-op-muted"> {use.status}</span>}
              </span>
            ))}
            {slotsClosed ? null : `, ${freeSlots === 1 ? "1 free slot" : `${freeSlots} free slots`}`}
          </p>
          <p className="pf-show-links">
            {collaborators.length > 0 ? <span>With {collaborators.map((person) => (person.status === "invited" ? `${person.handle} (invited)` : person.handle)).join(", ")}</span> : null}
            <Link href={projectTabHref(base, "settings")}>{collaborators.length === 0 ? "Invite a collaborator" : "Manage collaborators"}</Link>
          </p>
        </div>

        <div className="pf-show-main">
          <ProjectTabs<ProjectTabKey> items={items} initial={tab} base={base} defaultKey="journal" label="Project sections" idPrefix="pf-project" />
        </div>
      </div>
    </div>
  );
}
