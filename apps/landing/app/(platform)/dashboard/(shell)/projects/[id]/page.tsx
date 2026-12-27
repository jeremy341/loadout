import { NOT_ARCHIVED } from "@/lib/platform/project-shelf";
import type { Metadata } from "next";
import { shipSources } from "@/lib/platform/ship-sources";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActivityHeatmap } from "@/app/_components/platform/ActivityHeatmap";
import { ProjectExpedition } from "@/app/_components/platform/expeditions/ProjectExpedition";
import { CollaboratorProject } from "@/app/_components/platform/CollaboratorProject";
import { CollaboratorsBlock } from "@/app/_components/platform/CollaboratorsBlock";
import { DeleteProject } from "@/app/_components/platform/DeleteProject";
import { LapsePanel } from "@/app/_components/platform/LapsePanel";
import { HardwareFunding } from "@/app/_components/platform/HardwareFunding";
import { CoverUpload } from "@/app/_components/platform/CoverUpload";
import { ProjectJournal } from "@/app/_components/platform/ProjectJournal";
import { PinSetting } from "@/app/_components/platform/ProjectVisibilityControls";
import { ProjectTabLink, ProjectTabs, type ProjectTabItem } from "@/app/_components/platform/ProjectTabs";
import { ProjectCover } from "@/app/_components/platform/ProjectCover";
import { ProjectShipCard, ProjectTrackCard } from "@/app/_components/platform/ProjectSide";
import { ProjectSettingsForm } from "@/app/_components/platform/ProjectSettingsForm";
import { Button } from "@/components/ui/Button";
import { Panel } from "@/components/ui/Panel";
import { Status } from "@/components/ui/Status";
import { statusKeyFor } from "@/components/ui/statuses";
import { StageProgress } from "@/app/_components/platform/StageProgress";
import { ToolbeltSection } from "@/app/_components/platform/ToolbeltSection";
import { ToolbeltUsers } from "@/app/_components/platform/ToolbeltUsers";
import "@/app/_components/platform/project-page.css";
import "@/app/_components/platform/project-stasis.css";
import "@/app/_components/platform/page-tops.css";
import { dayTotals } from "@/lib/platform/activity";
import { db } from "@/lib/platform/db";
import { searchEquippableTools } from "@/lib/platform/discover-data";
import { eligibilityRefusal } from "@/lib/platform/eligibility-gate";
import { journalOpen } from "@/lib/platform/journal";
import { journalStats, listJournal } from "@/lib/platform/journal-data";
import { coverOf, photosByEntry, shipJournals } from "@/lib/platform/media-data";
import { pendingTracked, trackedShipJournals } from "@/lib/platform/tracked-time";
import { uploadsEnabled } from "@/lib/platform/uploads";
import { listUsersOfTool, listUsesForProject, usedByCounts } from "@/lib/platform/profile-data";
import { normalizeStatus } from "@/lib/platform/profile";
import { discountForHours, formatDiscount, hoursToNextLevel, LEVEL_CAP, levelForHours, projectHours } from "@/lib/platform/progress";
import { trackProgressForPerson } from "@/lib/platform/progress-data";
import { listCollaborators } from "@/lib/platform/collaborators-data";
import { parseProjectTab, projectTabHref, shipChecksLeft, shipChecksLine, tabFor, type ProjectTabKey } from "@/lib/platform/project-tabs";
import { MAX_PINNED } from "@/lib/platform/profile";
import { projectStatusLabel } from "@/lib/platform/projects";
import { relativeTime } from "@/lib/platform/explore-feed";
import { repoHost } from "@/lib/platform/search-view";
import { requireViewer } from "@/lib/platform/session";
import { HELD_MESSAGE } from "@/lib/platform/ship";
import { checkShip, firstTriggerBlocker, shipsAgain } from "@/lib/platform/ship-gate";
import { TOOLBELT_USERS_MAX } from "@/lib/platform/toolbelt-ui";
import { activeUses, EQUIP_STATUSES, TOOLBELT_MAX_PER_PROJECT } from "@/lib/platform/toolbelt";

export const metadata: Metadata = { title: "Project - LOADOUT" };

// Ship blockers a builder clears by editing the project's details, so the next step opens Settings and not the journal.
const FIXED_IN_SETTINGS: readonly string[] = ["description_required", "track_required", "source_required", "source_invalid", "demo_required", "demo_invalid", "demo_is_repo", "design_demo_invalid", "build_demo_video_required", "repo_not_git", "repo_not_found", "demo_unreachable"];
// A journal entry cannot clear these, so it is not offered as the next step for them.
const NOT_FIXED_BY_JOURNAL: readonly string[] = ["cover_required", "hackatime_hours", "address_required"];

// Where one failing ship check is cleared. Checks cleared outside this page go to the ship page, which explains each.
function fixFor(code: string, base: string, open: boolean): { href: string; tab?: ProjectTabKey } {
  if (open && code === "cover_required") return { href: `${base}#project-image` };
  if (open && FIXED_IN_SETTINGS.includes(code)) return { href: projectTabHref(base, "settings"), tab: "settings" };
  if (open && code.startsWith("journal")) return { href: `${base}/journal/new` };
  return { href: `${base}/ship` };
}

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
  const [trackProgress, entries, stats, cover, collaborators, tracked, refusal, sources, uses, users, blockRows, usedByAll, pinnedCount] = await Promise.all([
    trackProgressForPerson(viewer.id),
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
    usedByCounts([project.id]),
    db().project.count({ where: { ownerId: viewer.id, pinned: true, ...NOT_ARCHIVED } }),
  ]);
  // A level belongs to the whole track, so it counts the approved hours of all the builder's projects on it.
  const trackHours = trackProgress.find((row) => row.track === project.track)?.approved ?? 0;
  const trackLevel = levelForHours(trackHours);
  const hoursToNextTrackLevel = hoursToNextLevel(trackHours);
  const trackDiscount = formatDiscount(discountForHours(trackHours));
  const [photos, journals] = await Promise.all([photosByEntry(entries.map((entry) => entry.id)), shipJournals(entries)]);
  // The 8 hour rule is a warning while the builder works and a blocker only at submit (checkShip).
  const ship = checkShip(project, [...journals, ...trackedShipJournals(tracked)], new Date(), {
    uploadsOn,
    eligibilityRefusal: refusal,
    priorApprovedMinutes: project.approvedMinutes,
    ...sources,
  });
  const trigger = firstTriggerBlocker(ship);
  const triggerReason = trigger?.message ?? null;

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
  const usedBy = usedByAll[project.id] ?? 0;

  const shipLeft = shipChecksLeft(ship.items);
  const shipLine = shipChecksLine(shipLeft);
  // The one text link beside the title that points at Ship. It only restates the status and the checks the Ship tab already shows.
  // A rejected project can be shipped again from where it stands, so the ship controls treat it as not yet shipped.
  const again = shipsAgain(project);
  const shipStatus = again ? "draft" : status;
  const canShip = open || again;
  const shipHint = shipStatus === "needs-changes" ? "Read the changes requested" : !canShip ? "See where it stands" : triggerReason === null ? "Ready to ship" : null;
  const nextStepText = shipStatus === "needs-changes" ? (shipHint ?? "Read the changes requested") : canShip ? (triggerReason ?? shipHint ?? "Add a journal entry when you have work to record.") : (shipHint ?? "Check the current ship status.");
  // Which control is the one filled button for this state. It changes no rule: the ship page and the server still check everything.
  const nextAction = !canShip ? "wait" : shipStatus === "needs-changes" ? "changes" : trigger === null ? "ship" : open && FIXED_IN_SETTINGS.includes(trigger.code) ? "details" : open && !NOT_FIXED_BY_JOURNAL.includes(trigger.code) ? "journal" : "wait";
  const shipRequirementsSummary = canShip ? (shipLine ?? "No blocking ship checks right now.") : "Open the ship status for where this project stands.";
  // Same unit as the approved hours beside it: a number and H, hundredths at most.
  const loggedHours = Number.isInteger(stats.hours) ? stats.hours : Math.round(stats.hours * 100) / 100;
  // The cover block only shows while it can change or when there is a picture; a locked project with none has nothing to show.
  const showCover = cover !== null || journalOpen(project.status);
  const base = `/dashboard/projects/${project.id}`;
  const source = repoHost(project.repoUrl);
  const demo = repoHost(project.demoUrl);

  // A rejection sits beside the status, so the page shows it in the status' place: never "In review" next to "Rejected".
  const shownStatus = project.rejectedAt && status !== "banned" ? "rejected" : project.status;
  const statusKey = statusKeyFor(shownStatus);
  const journalNewHref = `${base}/journal/new`;
  const track = project.track?.toLowerCase();
  const facts = [
    { label: "Approved hours", value: `${hours.approved} H` },
    { label: "Logged by you", value: `${loggedHours} H` },
    { label: "Journal entries", value: entries.length },
    ...(project.repoUrl ? [{ label: "Used by", value: usedBy }] : []),
  ];
  // The upload control sits at the top of the side column while it works, and lower down while uploads are off.
  const coverControl = showCover ? (
    <div className="pf-wb-sheet pf-wb-upload pf-paper" id="project-image">
      <CoverUpload projectId={project.id} title={project.title} enabled={uploadsOn} cover={cover} locked={!journalOpen(project.status)} />
    </div>
  ) : null;

  const items: ProjectTabItem<ProjectTabKey>[] = [
    {
      key: "journal",
      label: "Journal",
      panel: (
        <section className="pf-wb-journal" aria-labelledby="pf-wb-journal-title">
          <h2 id="pf-wb-journal-title" className="pf-z-heading">Journal entries</h2>
          <ProjectJournal projectId={project.id} entries={entries} photos={photos} totalHours={stats.hours} open={open} rejected={Boolean(project.rejectedAt)} handle={project.owner.handle} startedAt={project.createdAt} />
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
    {
      key: "settings",
      label: "Settings",
      panel: (
        <>
          <Panel title="Project details" className="pf-op-tab-panel">
            <ProjectSettingsForm project={{ id: project.id, title: project.title, description: project.description, capabilityStatement: project.capabilityStatement, openSourceLicense: project.openSourceLicense, track: project.track, status: project.status, repoUrl: project.repoUrl, demoUrl: project.demoUrl }} />
          </Panel>
          <div className="pf-wb-pair">
            <Panel title="Collaborator management" className="pf-op-tab-panel">
              <CollaboratorsBlock projectId={project.id} collaborators={collaborators} />
            </Panel>
            <Panel title="Profile visibility" className="pf-op-tab-panel">
              <PinSetting id={project.id} title={project.title} status={status} pinned={project.pinned} pinnedCount={pinnedCount} max={MAX_PINNED} />
            </Panel>
          </div>
          <Panel title="Danger zone" tone="error" className="pf-op-tab-panel">
            {project.heldAt ? (
              <p className="pf-muted">{HELD_MESSAGE}</p>
            ) : project.approvedMinutes > 0 ? (
              <p className="pf-muted">This project has approved hours, so it can&apos;t be deleted.</p>
            ) : (
              <DeleteProject id={project.id} title={project.title} />
            )}
          </Panel>
        </>
      ),
    },
  ];

  return (
    <div className="pf-column pf-wb">
      <Link className="pf-back" href="/dashboard/projects">
        <svg viewBox="0 0 12 12" width="16" height="16" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
          <path d="M1 5h10v2H1zM3 3h2v2H3zM3 7h2v2H3z" />
        </svg>
        Back to projects
      </Link>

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

      <div className="pf-wb-grid" data-track={track}>
        <div className="pf-wb-cover pf-paper">
          <div className="pf-op-cover" data-cover={cover ? "image" : "none"}>
            <ProjectCover status={project.status} track={project.track} hours={hours} large depth={false} badges={false} cover={cover} title={project.title} />
          </div>
        </div>

        <header className="pf-wb-head">
          <h1 className="pf-z-title pf-op-title" data-long={project.title.length > 40 ? "true" : undefined}>{project.title}</h1>
          <p className="pf-op-meta">
            {statusKey ? <Status status={statusKey} className="pf-column-pill" /> : <span className="pf-column-pill" data-status={status}>{projectStatusLabel(project.status)}</span>}
            <span className="pf-column-tag">
              <span className="pf-wb-swatch" aria-hidden="true" />
              {project.track ?? "Track not picked"}
            </span>
            {project.owner.handle ? <Link className="pf-meta-link" href="/dashboard/profile">{project.owner.handle}</Link> : <span>a builder</span>}
            <span className="pf-op-muted">Started {relativeTime(project.createdAt)}</span>
          </p>
          <section aria-labelledby="pf-op-desc-title">
            <h2 id="pf-op-desc-title" className="pf-sr">Description</h2>
            <p className={project.description ? "pf-op-desc" : "pf-op-desc pf-op-muted"}>{project.description ?? "No description yet."}</p>
          </section>
        </header>

        <div className="pf-wb-route pf-paper">
          <section className="pf-op-progress" aria-labelledby="pf-op-progress-title">
            <h2 id="pf-op-progress-title" className="pf-sr">Project progress</h2>
            <StageProgress status={shownStatus} track={project.track} />
          </section>
          <section className="pf-op-next" data-action={nextAction} aria-labelledby="pf-op-next-title">
            <div className="pf-wb-next-text">
              <h2 id="pf-op-next-title" className="pf-z-heading">Next step</h2>
              <p>{nextStepText}</p>
            </div>
            <div className="pf-op-actions">
              {nextAction === "journal" ? <Button variant="primary" href={journalNewHref}>New journal entry</Button> : null}
              {nextAction === "details" ? <ProjectTabLink tab="settings" href={projectTabHref(base, "settings")} variant="primary">Edit project details</ProjectTabLink> : null}
              {nextAction === "ship" ? <Button variant="primary" href={`${base}/ship`}>Review and ship</Button> : null}
              {nextAction === "changes" ? <Button variant="primary" href={`${base}/ship`}>See what to change</Button> : null}
              {open && nextAction !== "journal" ? <Button href={journalNewHref}>New journal entry</Button> : null}
            </div>
          </section>
        </div>

        <ProjectShipCard
          projectId={project.id}
          open={open}
          status={shipStatus}
          checks={ship.items.map(({ code, label, state }) => ({ code, label, state, fix: fixFor(code, base, open) }))}
          checksSummary={shipRequirementsSummary}
          checksLeft={shipLeft}
        />

        <div className="pf-wb-main">
          <section className="pf-wb-facts pf-paper" aria-labelledby="pf-op-stats-title">
            <h2 id="pf-op-stats-title" className="pf-sr">Project stats</h2>
            <dl className="pf-wb-figures">
              {facts.map((fact) => (
                <div key={fact.label}>
                  <dt className="pf-z-label">{fact.label}</dt>
                  <dd className="pf-z-figure" data-size="md">{fact.value}</dd>
                </div>
              ))}
            </dl>
          </section>
          <ProjectTabs<ProjectTabKey> items={items} initial={tab} base={base} defaultKey="journal" label="Project sections" idPrefix="pf-project" />
        </div>

        <div className="pf-wb-rail">
          {uploadsOn ? coverControl : null}

          <div className="pf-wb-sheet pf-paper">
            <ProjectTrackCard
              base={base}
              track={project.track}
              level={trackLevel}
              levelCap={LEVEL_CAP}
              hoursToNextLevel={hoursToNextTrackLevel}
              discount={trackDiscount}
              slots={activeUses(uses).map((use) => ({ id: use.id, status: use.status, tool: { title: use.tool.title } }))}
              slotsClosed={!EQUIP_STATUSES.includes(status)}
            />

            <section aria-labelledby="pf-op-links-title">
              <h2 id="pf-op-links-title" className="pf-z-heading">Project links</h2>
              <div className="pf-op-links">
                {project.repoUrl ? (
                  <a className="pf-op-link" href={project.repoUrl} target="_blank" rel="noopener noreferrer">
                    <span>Source</span>
                    {source ? <span className="pf-op-link-host">{source.split("/")[0]}</span> : null}
                  </a>
                ) : null}
                {project.demoUrl ? (
                  <a className="pf-op-link" href={project.demoUrl} target="_blank" rel="noopener noreferrer">
                    <span>Demo</span>
                    {demo ? <span className="pf-op-link-host">{demo.split("/")[0]}</span> : null}
                  </a>
                ) : null}
                {hardware ? (
                  <a className="pf-op-link" href="https://lapse.hackclub.com/timelapse/create" target="_blank" rel="noopener noreferrer">
                    <span>Start timelapse</span>
                  </a>
                ) : null}
                {!project.repoUrl && !project.demoUrl && !hardware ? <p className="pf-op-muted">No links added yet.</p> : null}
              </div>
            </section>

            <section aria-labelledby="pf-op-collab-title">
              <h2 id="pf-op-collab-title" className="pf-z-heading">Collaborators</h2>
              <p className="pf-op-collab-count">
                {collaborators.length === 0 ? "No collaborators yet." : `${collaborators.length} ${collaborators.length === 1 ? "collaborator" : "collaborators"} on this project.`}
              </p>
              {collaborators.length > 0 ? (
                <ul className="pf-op-collab-summary">
                  {collaborators.map((person) => (
                    <li key={person.handle}>
                      <span>{person.handle}</span>
                      <span className="pf-op-muted">{person.status === "invited" ? "Invited" : "On the project"}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <ProjectTabLink tab="settings" href={projectTabHref(base, "settings")}>{collaborators.length === 0 ? "Invite a collaborator" : "Manage collaborators"}</ProjectTabLink>
            </section>
          </div>

          {uploadsOn ? null : coverControl}

          <ActivityHeatmap totals={dayTotals(entries)} now={new Date()} own={open} />
        </div>
      </div>
    </div>
  );
}
