import { NOT_ARCHIVED } from "@/lib/platform/project-shelf";
import type { Metadata } from "next";
import { shipSources } from "@/lib/platform/ship-sources";
import { notFound } from "next/navigation";
import { ProjectExpedition } from "@/app/_components/platform/expeditions/ProjectExpedition";
import { CollaboratorProject } from "@/app/_components/platform/CollaboratorProject";
import { LapsePanel } from "@/app/_components/platform/LapsePanel";
import { HardwareFunding } from "@/app/_components/platform/HardwareFunding";
import { Panel } from "@/components/ui/Panel";
import { ToolbeltSection } from "@/app/_components/platform/ToolbeltSection";
import { ToolbeltUsers } from "@/app/_components/platform/ToolbeltUsers";
// Last of the components: it brings the page's own styles, which refine the ones above.
import { ProjectEditView } from "@/app/_components/platform/ProjectEditView";
import { ProjectShow } from "@/app/_components/platform/ProjectShow";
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
import { parseProjectTab, shipChecksLeft, tabFor } from "@/lib/platform/project-tabs";
import { requireViewer } from "@/lib/platform/session";
import { HELD_MESSAGE } from "@/lib/platform/ship";
import { checkShip, firstTriggerBlocker, shipsAgain } from "@/lib/platform/ship-gate";
import { TOOLBELT_USERS_MAX } from "@/lib/platform/toolbelt-ui";
import { activeUses, EQUIP_STATUSES, TOOLBELT_MAX_PER_PROJECT } from "@/lib/platform/toolbelt";

export const metadata: Metadata = { title: "Project - LOADOUT" };

type OwnProject = NonNullable<Awaited<ReturnType<typeof ownProject>>>;

const ownProject = (id: string, ownerId: string) => db().project.findFirst({ where: { id, ownerId, ...NOT_ARCHIVED } });

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireViewer();
  const { id } = await params;
  const query = await searchParams;
  const project = await ownProject(id, viewer.id);
  // Not the owner: a collaborator gets their own view here, anyone else a 404.
  if (!project) return (await CollaboratorProject({ id, viewerId: viewer.id })) ?? notFound();

  const askedTab = parseProjectTab(query.tab);
  // Edit is its own page at ?tab=settings, so every link that asks for a setting still lands on it. It shows nothing of the ship
  // check, so it does not wait for GitHub.
  if (askedTab === "settings") return ProjectEdit({ project, viewerId: viewer.id });

  const hours = projectHours(project);
  const status = normalizeStatus(project.status);
  const hardware = project.track === "Hardware";
  const open = journalOpen(status);
  // Every read below is scoped to this project or this builder and none depends on another, so they run together.
  const [entries, stats, cover, collaborators, tracked, refusal, sources, uses, users, blockRows, coding] = await Promise.all([
    listJournal(project.id),
    journalStats(project.id),
    coverOf(project.id),
    listCollaborators(project.id, viewer.id),
    pendingTracked(db(), project, new Date()),
    eligibilityRefusal(viewer),
    shipSources(project, { rememberFailure: true }),
    listUsesForProject(project.id),
    listUsersOfTool(project.id, viewer.id),
    db().toolbeltBlock.findMany({ where: { makerId: viewer.id }, select: { blockedId: true } }),
    projectCodingTime(viewer.id, project.id),
  ]);
  const [photos, journals] = await Promise.all([photosByEntry(entries.map((entry) => entry.id)), shipJournals(entries)]);
  // The 8 hour rule is a warning while the builder works and a blocker only at submit (checkShip).
  const ship = checkShip(project, [...journals, ...trackedShipJournals(tracked)], new Date(), {
    uploadsOn: uploadsEnabled(),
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

  return (
    <ProjectShow
      project={project}
      cover={cover}
      // One total: tracked Hackatime time plus what the journal adds on top of it.
      hours={{ logged: stats.hours + coding.totalHours, journal: stats.hours, approved: hours.approved, sample: coding.sample }}
      ship={{ label: shipLabel, next: shipNext, stamp: shipStatus === "submitted" }}
      open={open}
      entries={entries}
      photos={photos}
      equipped={activeUses(uses).map((use) => ({ id: use.id, title: use.tool.title, status: use.status }))}
      slotsClosed={!EQUIP_STATUSES.includes(status)}
      collaborators={collaborators}
      tab={tabFor(askedTab, hardware)}
      // The creation wizard sends the builder here with ?created=1 once, for one welcome line.
      justCreated={query.created === "1"}
      panels={{
        hardware: hardware ? (
          <div className="pf-wb-pair">
            <Panel title="Timelapse evidence" className="pf-op-tab-panel">
              <LapsePanel />
            </Panel>
            <Panel title="Hardware costs" className="pf-op-tab-panel">
              <HardwareFunding />
            </Panel>
          </div>
        ) : null,
        toolbelt: (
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
            <div className="pf-op-expedition">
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
      }}
    />
  );
}

async function ProjectEdit({ project, viewerId }: Readonly<{ project: OwnProject; viewerId: string }>) {
  const [cover, collaborators, pinnedCount, coding] = await Promise.all([
    coverOf(project.id),
    listCollaborators(project.id, viewerId),
    db().project.count({ where: { ownerId: viewerId, pinned: true, ...NOT_ARCHIVED } }),
    projectCodingTime(viewerId, project.id),
  ]);
  const deleteRefusal = project.heldAt ? HELD_MESSAGE : project.approvedMinutes > 0 ? "This project has approved hours, so it can't be deleted." : null;

  return (
    <ProjectEditView
      project={{ id: project.id, title: project.title, description: project.description, capabilityStatement: project.capabilityStatement, openSourceLicense: project.openSourceLicense, track: project.track, status: project.status, repoUrl: project.repoUrl, demoUrl: project.demoUrl }}
      open={journalOpen(normalizeStatus(project.status))}
      uploadsOn={uploadsEnabled()}
      hours={projectHours(project)}
      cover={cover}
      coding={coding}
      collaborators={collaborators}
      pinned={project.pinned}
      pinnedCount={pinnedCount}
      deleteRefusal={deleteRefusal}
    />
  );
}
