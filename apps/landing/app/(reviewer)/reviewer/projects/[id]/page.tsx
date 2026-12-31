import { isRealId } from "@/reviewer-dash/lib/real";
import { StatTile, StatTiles } from "@/reviewer-dash/app/_components/StatTiles";
/* eslint-disable @next/next/no-img-element */
import { DoubleDipBanner } from "@/reviewer-dash/app/_components/DoubleDipBanner";
import { ProjectRecordSummary } from "@/reviewer-dash/app/_components/ProjectRecordSummary";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requirePage, can } from "@/reviewer-dash/lib/guard";
import { getProject, listCollaboratorsForProject, listProjectNotes } from "@/reviewer-dash/lib/db";
import { builderNameFor, canReadReviewEvidence, viewerIsOnProject } from "@/reviewer-dash/lib/reviewAccess";
import { fetchCommits, type CommitResult } from "@/reviewer-dash/lib/commits";
import { attachCommitEvidence } from "@/reviewer-dash/lib/commitEvidence";
import { fetchHackatimeReportsForProject, fetchLapsesForProject, type HackatimeContributor } from "@/reviewer-dash/lib/hackatime";
import { hackatimeSummaryText } from "@/reviewer-dash/lib/hackatimeEvidence";
import { HackatimePanel } from "@/reviewer-dash/app/_components/HackatimePanel";
import { LapsePanel } from "@/reviewer-dash/app/_components/LapsePanel";
import {
  reReviewProject,
  archiveProject,
  rejectProject,
  unrejectProject,
  banProject,
  unbanProject,
  toggleProjectPeak,
  deflateProjectHours,
} from "@/reviewer-dash/app/actions";
import { ORE_PER_HOUR } from "@/lib/platform/review";
import { correctionPeople } from "@/lib/platform/correction-people";
import { db } from "@/lib/platform/db";
import { airtableSettings } from "@/lib/platform/integrations/service-settings";
import { AirtableCard } from "./AirtableCard";
import type { Track } from "@/lib/platform/progress";
import { TrackBadge, trackOfProject, BeaconBadge, ShipBadges } from "@/reviewer-dash/app/_components/ProjectBadges";
import { CommitList } from "@/reviewer-dash/app/_components/CommitList";
import { ProjectNotes } from "@/reviewer-dash/app/_components/ProjectNotes";
import { renderMarkdown } from "@/reviewer-dash/lib/markdown";
import { isAllowedImageSrc, isSafeUrl } from "@/reviewer-dash/lib/safeUrl";
import { slackHandle } from "@/reviewer-dash/lib/slack";
import { staffName } from "@/reviewer-dash/lib/staffName";
import { creditWord, showsChecks } from "@/reviewer-dash/lib/reviewStats";
import {
  ActionButton,
  Badge,
  ButtonLink,
  Callout,
  Card,
  CardHeader,
  EmptyState,
  Flash,
  Input,
  Muted,
  PageHeader,
  StatusBadge,
  TextLink,
  Textarea,
  Timeline,
  formatDateTime,
  type Tone,
} from "@/reviewer-dash/app/_ui/ui";

export const dynamic = "force-dynamic";

const AUDIT_VERDICT: Record<string, { label: string; tone: Tone }> = {
  first_pass_approved: { label: "First pass approved", tone: "neutral" },
  first_pass_banned: { label: "First pass proposed ban", tone: "danger" },
  ban_overturned: { label: "Ban overturned", tone: "info" },
  sent_back: { label: "Sent back to first pass", tone: "info" },
  unshipped: { label: "Unshipped", tone: "info" },
  ban_lifted: { label: "Ban lifted", tone: "info" },
  hours_corrected: { label: "Hours corrected", tone: "warning" },
  approved: { label: "Approved", tone: "success" },
  needs_changes: { label: "Changes requested", tone: "danger" },
  banned: { label: "Banned", tone: "danger" },
  sent_to_first_pass: { label: "Sent to first pass", tone: "info" },
  reverted: { label: "Reverted", tone: "info" },
};

// A verdict this page has no label for is shown by its own name.
const verdictBadge = (verdict: string): { label: string; tone: Tone } =>
  AUDIT_VERDICT[verdict] ?? { label: verdict.replace(/_/g, " "), tone: "danger" };

const DIVIDER = "mt-4 border-t border-[var(--border)] pt-4";

// Notes saved from some forms carry a literal backslash-r (a pasted CRLF that
// was escaped), which would show up as noise in the text.
function cleanNote(s: string | null): string {
  return (s ?? "").replace(/\\r\\n|\\r|\\n/g, "\n").replace(/\r/g, "").trim();
}

// The internal audit note is "SECTION HEADER:\ntext" blocks; set the headers
// (TECHNICAL FEATURES, DEFLATION REASON, NOTES, ...) apart, keep the text as-is.
function AuditNoteText({ text }: { text: string }) {
  const lines = cleanNote(text).split("\n");
  return (
    <div className="whitespace-pre-wrap break-words text-sm">
      {lines.map((line, i) =>
        /^[A-Z][A-Z ]+:$/.test(line.trim()) ? (
          <div key={i} className="hc-eyebrow mt-2 first:mt-0">
            {line.trim()}
          </div>
        ) : (
          <div key={i}>{line || " "}</div>
        ),
      )}
    </div>
  );
}

// One staff action on a real ship: what it does, a reason and the button.
function ReasonAction({
  projectId,
  action,
  fields = {},
  title,
  note,
  label,
  pending,
  confirm,
  danger = false,
}: {
  projectId: number;
  action: (formData: FormData) => Promise<void>;
  fields?: Record<string, string>;
  title: string;
  note: string;
  label: string;
  pending: string;
  confirm: string;
  danger?: boolean;
}) {
  return (
    <div className={DIVIDER}>
      <h3 className="hc-heading text-sm">{title}</h3>
      <p className="hc-caption mb-2 mt-1 text-xs">{note}</p>
      <form action={action} className="flex flex-col gap-2">
        <input type="hidden" name="projectId" value={projectId} />
        {Object.entries(fields).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <Input aria-label={`Reason: ${title}`} name="reason" required placeholder="Reason (at least a short sentence)" />
        <div>
          <ActionButton variant={danger ? "danger" : "outline"} size="sm" pendingLabel={pending} confirm={confirm}>
            {label}
          </ActionButton>
        </div>
      </form>
    </div>
  );
}

// The owner's handle and the commit list stream in behind Suspense so a slow lookup never holds the page.

async function OwnerHandleName({
  slackId,
  render,
}: {
  slackId: string | null | undefined;
  render: (handle: string | null) => string;
}) {
  return <>{render(await slackHandle(slackId))}</>;
}

async function CommitCount({ commits }: { commits: Promise<CommitResult> }) {
  const c = await commits;
  return <>{c.total ?? `${c.commits.length}${c.hasMore ? "+" : ""}`}</>;
}

async function Commits({ commits, projectId }: { commits: Promise<CommitResult>; projectId: number }) {
  return <CommitList result={await commits} projectId={projectId} />;
}

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const access = await requirePage("reviewer");
  const { id } = await params;
  const { error, ok } = await searchParams;
  const projectId = Number(id);
  if (!Number.isFinite(projectId)) notFound();
  const data = await getProject(projectId);
  if (!data) notFound();
  // Added for the role model (R roles): the same visibility as the review desk and the search. A reviewer limited to one queue gets a
  // 404 for a ship of the other queue; the integrity and second-pass stages need the integrity tab.
  if (!canReadReviewEvidence(access, data.project)) notFound();
  const { project, journals } = data;
  // Reviewers' internal justifications are staff context, same audience as the review page, so they need review access.
  const canSeeReviews = can(access, "reviewer");
  // The verdicts on record, from the same rows the review view shows.
  const audits = canSeeReviews ? data.reviewAudits : [];
  const [notes, collaborators] = await Promise.all([listProjectNotes(projectId), listCollaboratorsForProject(projectId)]);
  // A reviewer who built this project or collaborates on it reads its evidence and verdicts, but not what other reviewers wrote about
  // it: the justifications, the staff notes and the words in the review history are for the staff who judge it.
  const ownProject = viewerIsOnProject(access, project, collaborators);
  const showReviewerNotes = canSeeReviews && !ownProject;
  // Evidence reads use the stored rows for the owner and accepted collaborators.
  const hackatimePeople: HackatimeContributor[] = [
    {
      userId: project.user_id,
      name: project.users?.display_name ?? project.user_id,
      sampleIdentity: project.users?.slack_id,
      sampleProjectNames: project.hackatime_projects ?? [],
    },
    ...collaborators
      .filter((person) => person.status === "accepted")
      .map((person) => ({
        userId: person.user_id,
        name: person.users?.display_name ?? person.user_id,
        sampleIdentity: person.users?.slack_id,
        sampleProjectNames: person.hackatime_projects ?? [],
      })),
  ];
  const [hackatimeReports, lapses] = await Promise.all([
    fetchHackatimeReportsForProject(project.id, hackatimePeople),
    fetchLapsesForProject(project.id),
  ]);
  // Started now, awaited inside Suspense boundaries below.
  const commits = fetchCommits(project.repo_url).then((result) => attachCommitEvidence(result, project.id));

  // One track per project: picked at creation, open until it is submitted, locked from then on.
  const track = project.track ?? trackOfProject(project.id);
  const trackOpen = ["draft", "logging", "needs_changes"].includes(project.status);
  const journalHours = Math.round(journals.reduce((s, j) => s + (Number(j.hours) || 0), 0) * 10) / 10;
  const hasHackatimeData = hackatimeReports.some((person) => person.report.totalSeconds !== null);
  const hackatimeSeconds = hackatimeReports.reduce((sum, person) => sum + (person.report.totalSeconds ?? 0), 0);
  const hackatimeHours = hasHackatimeData ? Math.round((hackatimeSeconds / 3600) * 10) / 10 : null;
  const totalHours = hackatimeHours ?? journalHours;
  const mappedHackatimeNames = [...new Set(hackatimeReports.flatMap((person) => person.report.projectNames))];

  // Banning, archiving, rejecting and sending back are admin actions;
  // reviewers only grade. Owner-only.
  const canModerate = can(access, "owner");
  // On a real ship archive, reject, restore, send back, lifting a ban and correcting hours are real (lib/platform). Banning is the
  // Ban verdict in a second pass, so the ban form below is for sample ships.
  const isReal = isRealId(project.id);
  // The Flagship mark is a grading call, not moderation, so any reviewer can do it, same as the initial verdict.
  // On a real ship the mark is only set on one that was submitted and isn't banned, and never on the viewer's own (desk-extras.ts).
  const canPeak = can(access, "reviewer") && (!isReal || (!ownProject && !project.banned_at && project.status !== "draft"));
  const canReReview = canModerate && (project.status === "approved" || project.status === "needs_changes") && !(isReal && (project.archived_at || project.rejected_at || ownProject));
  // Changing approved hours moves Ore and can cancel a builder's orders, so owners only (see deflateProjectHours in actions-people.ts).
  const canDeflate = access.isOwner && project.status === "approved" && !project.banned_at && !project.rejected_at && !(isReal && (ownProject || project.archived_at));
  const ownerName = (handle: string | null) =>
    project.users
      ? // Legal name for owners/final reviewers only.
        builderNameFor(access, project.users, { handle })
      : project.user_id;
  // A real team ship is corrected per person, as on sample ships: what each is credited with now.
  const correction = isReal && canDeflate ? await correctionPeople(project.id) : [];

  // The YSWS submission rows, on an approved real ship while sending is on.
  const airtableProject = isReal && canSeeReviews && project.status === "approved" && !project.banned_at && !project.rejected_at && !project.archived_at && airtableSettings().syncOn
    ? await db().project.findUnique({ where: { seq: projectId }, select: { id: true } })
    : null;
  const airtableNames = Object.fromEntries([
    [project.user_id, ownerName(null)],
    ...collaborators.map((c) => [c.user_id, c.users ? builderNameFor(access, c.users) : c.user_id]),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ButtonLink href="/projects" variant="ghost" size="sm" icon="view-back">
          Projects
        </ButtonLink>
        <ButtonLink href={`/review/${project.id}`} variant="outline" size="sm">
          Open in review view
        </ButtonLink>
      </div>

      <div className="flex items-start gap-4">
        {isAllowedImageSrc(project.image_url) && (
          <img
            src={project.image_url}
            alt=""
            referrerPolicy="no-referrer"
            className="hc-card h-20 w-20 shrink-0 object-cover md:h-24 md:w-24"
            data-density="flush"
          />
        )}
        <div className="min-w-0 flex-1">
          <PageHeader
            title={
              <>
                <span className="break-words">{project.name}</span>
                <span className="flex flex-wrap items-center gap-1">
                  <StatusBadge status={project.status} />
                  <TrackBadge projectId={project.id} track={project.track as Track | null | undefined} />
                  {project.is_peak && <BeaconBadge />}
                  <ShipBadges project={project} />
                  {project.archived_at && <Badge>Archived</Badge>}
                  {project.rejected_at && <Badge tone="danger">Rejected</Badge>}
                  {project.banned_at && <Badge tone="danger">Banned</Badge>}
                </span>
              </>
            }
            description={
              <span className="flex flex-wrap gap-x-3 gap-y-1">
                <span>
                  by{" "}
                  {project.users ? (
                    <TextLink href={`/players/${project.user_id}`} className="font-bold">
                      <Suspense fallback={ownerName(null)}>
                        <OwnerHandleName slackId={project.users.slack_id} render={ownerName} />
                      </Suspense>
                    </TextLink>
                  ) : (
                    project.user_id
                  )}
                </span>
                {collaborators.length > 0 && (
                  <span>
                    with{" "}
                    {collaborators.map((c, i) => (
                      <span key={c.id}>
                        {i > 0 && ", "}
                        {c.users ? (
                          <TextLink href={`/players/${c.user_id}`} className="font-bold">
                            {builderNameFor(access, c.users)}
                          </TextLink>
                        ) : (
                          c.user_id
                        )}
                        {c.status === "pending" && " (invited)"}
                      </span>
                    ))}
                  </span>
                )}
                <span>created {formatDateTime(project.created_at)}</span>
                {project.shipped_at && <span>shipped {formatDateTime(project.shipped_at)}</span>}
              </span>
            }
          />
        </div>
      </div>

      <ProjectRecordSummary project={project} />

      {(error || ok || project.rejected_at || project.banned_at || project.system_note || project.hours_deflated_at) && (
        <div className="flex flex-col gap-2">
          <Flash error={error} ok={ok} />
          {project.rejected_at && (
            <Callout tone="danger" icon="view-close">
              <div className="font-bold">Rejected{project.reject_by ? ` by ${project.reject_by}` : ""}</div>
              {project.reject_reason && <div className="mt-1 break-words">{project.reject_reason}</div>}
            </Callout>
          )}
          {project.banned_at && (
            <Callout tone="danger" icon="private">
              <div className="font-bold">Banned permanently{project.ban_by ? ` by ${project.ban_by}` : ""}</div>
              {project.ban_reason && <div className="mt-1 break-words">{project.ban_reason}</div>}
              <div className="mt-2 text-xs">
                This project can never be shipped again.
              </div>
            </Callout>
          )}
          <DoubleDipBanner systemNote={project.system_note} />
          {project.hours_deflated_at && (
            <Callout tone="warning" icon="important">
              <div className="font-bold">
                Hours deflated{project.hours_deflated_by ? ` by ${project.hours_deflated_by}` : ""} on{" "}
                {formatDateTime(project.hours_deflated_at)}
              </div>
              {project.deflation_reason && <div className="mt-1 break-words">{project.deflation_reason}</div>}
            </Callout>
          )}
        </div>
      )}

      <StatTiles>
        <StatTile
          label="Journal hours"
          value={`${journalHours}h`}
          icon="docs"
          hint={project.approved_hours !== null ? `${project.approved_hours}h credited` : undefined}
        />
        <StatTile label="Hackatime time" value={hackatimeSummaryText(hackatimeReports)} icon="clock" />
        <StatTile label="Journal entries" value={journals.length} icon="docs" />
        <StatTile
          label="Commits"
          value={
            <Suspense fallback={<Muted>...</Muted>}>
              <CommitCount commits={commits} />
            </Suspense>
          }
          icon="github"
        />
      </StatTiles>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardHeader title="About" icon="info" />
            {project.description ? (
              <p className="break-words text-sm">{project.description}</p>
            ) : (
              <Muted className="text-sm">No description.</Muted>
            )}
            {project.is_update && project.update_notes && (
              <div className="hc-panel mt-3 text-sm">
                <div className="hc-eyebrow">What changed since last approval</div>
                <div className="mt-1 whitespace-pre-wrap break-words">{project.update_notes}</div>
              </div>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {isSafeUrl(project.repo_url) && (
                <ButtonLink href={project.repo_url} external variant="outline" size="sm" icon="github">
                  Repo
                </ButtonLink>
              )}
              {isSafeUrl(project.demo_url) && (
                <ButtonLink href={project.demo_url} external variant="outline" size="sm" icon="external">
                  Demo
                </ButtonLink>
              )}
              {!isSafeUrl(project.repo_url) && !isSafeUrl(project.demo_url) && (
                <Muted className="text-sm">No links yet.</Muted>
              )}
            </div>
            {track && (
              <p className="mt-3 text-sm">
                Track: <span className="font-bold">{track}</span>. {trackOpen ? "Open until submit." : "Locked on submit."}
              </p>
            )}
            {mappedHackatimeNames.length > 0 && (
              <p className="mt-3 text-xs hc-muted">Hackatime: {mappedHackatimeNames.join(", ")}</p>
            )}
            {project.review_note && (
              <div className="hc-panel mt-4 text-sm">
                <div className="hc-eyebrow">
                  Reviewer note{project.review_note_by ? `, by ${staffName(project.review_note_by)}` : ""}
                </div>
                <div className="mt-1 whitespace-pre-wrap break-words">{project.review_note}</div>
              </div>
            )}
          </Card>

          <Card padding="flush">
            <CardHeader title="Commits" icon="github" />
            <Suspense fallback={<div role="status" aria-live="polite"><EmptyState title="Loading commits..." icon="github" /></div>}>
              <Commits commits={commits} projectId={project.id} />
            </Suspense>
          </Card>

          <Card padding="flush">
            <CardHeader title="Hackatime" icon="clock" />
            {hackatimeReports.map(({ userId, name, report }) => (
              <div key={userId}>
                {hackatimeReports.length > 1 && <p className="hc-eyebrow px-4 pt-4">{name}</p>}
                <HackatimePanel report={report} />
              </div>
            ))}
          </Card>

          <Card padding="flush">
            <CardHeader title="Lapses to watch" icon="external" />
            <LapsePanel lapses={lapses} />
          </Card>

          <Card padding="flush">
            <CardHeader title="Journal" icon="docs" count={journals.length} />
            {journals.length === 0 ? (
              <EmptyState title="No journal entries yet" icon="docs" />
            ) : (
              <ul>
                {journals.map((j) => (
                  <li key={j.id} className="hc-list-row px-4 py-3">
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="info">{Math.round((Number(j.hours) || 0) * 10) / 10}h</Badge>
                        {j.title && <span className="font-bold">{j.title}</span>}
                      </div>
                      <Muted className="text-xs">
                        {formatDateTime(j.created_at)}
                        {j.edited_at && `, edited ${formatDateTime(j.edited_at)}`}
                      </Muted>
                    </div>
                    <div
                      className="hc-markdown break-words text-sm"
                      dangerouslySetInnerHTML={{ __html: renderMarkdown(j.content) }}
                    />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {ownProject ? (
            <Callout tone="info" icon="private">
              This is your own project, so other reviewers&apos; notes and justifications are hidden here.
            </Callout>
          ) : (
            <ProjectNotes projectId={project.id} notes={notes} viewerId={access.session.personId} />
          )}

          {showReviewerNotes && (
            <Card padding="flush">
              <CardHeader title="Review justifications" icon="clipboard-text" count={audits.length} />
              {audits.length === 0 ? (
                <EmptyState title="No review justifications recorded yet" icon="clipboard-text" />
              ) : (
                <ul>
                  {audits.map((a) => {
                    const verdict = verdictBadge(a.verdict);
                    return (
                      <li
                        key={a.id}
                        className="flex flex-col gap-2 hc-list-row px-4 py-3"
                      >
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                          <Badge tone={verdict.tone}>{verdict.label}</Badge>
                          <span className="font-bold">{staffName(a.reviewer)}</span>
                          {a.claimed_hours != null && (
                            <Muted className="text-xs">
                              {a.claimed_hours}h claimed
                              {a.approved_hours != null && a.approved_hours !== a.claimed_hours
                                ? `, ${a.approved_hours}h ${creditWord(a.verdict)}`
                                : a.approved_hours != null
                                  ? `, ${creditWord(a.verdict)} in full`
                                  : ""}
                            </Muted>
                          )}
                          {showsChecks(a) && a.total_seconds != null && a.total_seconds > 0 && (
                            <Muted className="text-xs">
                              {Math.floor(a.total_seconds / 60)}m {a.total_seconds % 60}s on the review
                            </Muted>
                          )}
                          <Muted className="ml-auto text-xs">{formatDateTime(a.created_at)}</Muted>
                        </div>
                        {a.no_fraud_score && <p className="text-sm font-bold">No fraud score was run.</p>}
                        {a.audit_note && cleanNote(a.audit_note) && <AuditNoteText text={a.audit_note} />}
                        {a.note && cleanNote(a.note) && (
                          <div className="hc-panel whitespace-pre-wrap break-words text-sm">
                            <div className="hc-eyebrow">Note to builder</div>
                            {cleanNote(a.note)}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          )}

          <Card>
            <CardHeader title="Review history" icon="history" count={audits.length} />
            {/* Who decided what and when. The words written with a verdict are in the justifications above, for staff only. */}
            <Timeline
              empty="Not reviewed yet"
              entries={audits.map((a) => {
                const verdict = verdictBadge(a.verdict);
                return {
                  key: a.id,
                  title: (
                    <>
                      <Badge tone={verdict.tone}>{verdict.label}</Badge>
                      <span className="font-bold">{staffName(a.reviewer)}</span>
                    </>
                  ),
                  meta: formatDateTime(a.created_at),
                };
              })}
            />
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          {airtableProject && (
            <Suspense fallback={<Muted className="text-sm">Loading Airtable status...</Muted>}>
              <AirtableCard projectId={airtableProject.id} seq={project.id} names={airtableNames} canSend={access.isOwner} showNotes={!ownProject} />
            </Suspense>
          )}

          {canPeak && (
            <Card>
              <CardHeader title="Flagship" icon="rep" />
              <p className="hc-caption mb-3 text-sm">
                Mark a standout project as a Flagship. It goes to the top of Explore, and once it is approved its builder can request Custom Orders.
                It never changes the Ore for the project.
              </p>
              <form action={toggleProjectPeak}>
                <input type="hidden" name="projectId" value={project.id} />
                {!project.is_peak && <input type="hidden" name="isPeak" value="1" />}
                <ActionButton
                  variant={project.is_peak ? "outline" : "cream"}
                  size="sm"
                  icon={project.is_peak ? undefined : "rep"}
                  pendingLabel={project.is_peak ? "Removing..." : "Marking..."}
                >
                  {project.is_peak ? "Remove Flagship mark" : "Mark as Flagship"}
                </ActionButton>
              </form>
            </Card>
          )}

          {canModerate && (
            <Card>
              <CardHeader title="Staff actions" icon="admin-badge" />
              <p className="hc-caption mb-3 text-sm">
                {!isReal
                  ? "Everything here is reversible and kept in history. Nothing is erased."
                  : ownProject
                    ? "This is your own project or your team's, so another owner has to act on it."
                    : "Every action here needs a reason and is kept in history. A ship is banned with the Ban verdict in its spot check, and unshipped from its review view."}
              </p>
              {isReal && project.banned_at && !ownProject && (
                <form action={unbanProject} className="flex flex-col gap-2">
                  <input type="hidden" name="projectId" value={project.id} />
                  <p className="hc-caption text-sm">Lifting puts the ship back in review and tells the builder. No Ore moves.</p>
                  <Input aria-label="Why lift the ban" name="reason" required placeholder="Why lift the ban (kept in the audit log)" />
                  <div>
                    <ActionButton variant="outline" size="sm" pendingLabel="Lifting..." confirm="Lift the ban on this project?">
                      Lift ban
                    </ActionButton>
                  </div>
                </form>
              )}
              {isReal && !ownProject && (
                <>
                  {canReReview && (
                    <ReasonAction
                      projectId={project.id}
                      action={reReviewProject}
                      title="Send back to review"
                      note="Voids the verdict, takes back the Ore it earned from everyone credited and puts the ship first in the review queue. They are told why."
                      label="Send back to review"
                      pending="Sending..."
                      confirm="Send this project back to review? The Ore it earned is taken back."
                    />
                  )}
                  <ReasonAction
                    projectId={project.id}
                    action={archiveProject}
                    fields={project.archived_at ? { unarchive: "1" } : {}}
                    title={project.archived_at ? "Unarchive project" : "Archive project"}
                    note={
                      project.archived_at
                        ? "Puts it back where it was. No message is sent."
                        : "Hides it from every queue, count and public page, and from the builder's own list. No Ore moves and no message is sent."
                    }
                    label={project.archived_at ? "Unarchive" : "Archive"}
                    pending={project.archived_at ? "Unarchiving..." : "Archiving..."}
                    confirm={project.archived_at ? "Unarchive this project?" : "Archive this project?"}
                  />
                  {!project.archived_at && project.rejected_at && (
                    <ReasonAction
                      projectId={project.id}
                      action={unrejectProject}
                      title="Restore project"
                      note="Undoes the rejection and tells the builder."
                      label="Restore (un-reject)"
                      pending="Restoring..."
                      confirm="Restore this project?"
                    />
                  )}
                  {!project.archived_at && !project.rejected_at && !project.banned_at && (
                    <ReasonAction
                      projectId={project.id}
                      action={rejectProject}
                      title="Reject project"
                      note="Hides it from public pages and queues. The builder is told your reason and can ship it again. No Ore moves."
                      label="Reject project"
                      pending="Rejecting..."
                      confirm="Reject this project? The builder is told your reason."
                      danger
                    />
                  )}
                </>
              )}
              {!isReal && <div className="flex flex-wrap items-center gap-2">
                {canReReview && (
                  <form action={reReviewProject}>
                    <input type="hidden" name="projectId" value={project.id} />
                    <ActionButton size="sm" icon="view-reload" pendingLabel="Sending...">
                      Send back to review
                    </ActionButton>
                  </form>
                )}
                <form action={archiveProject}>
                  <input type="hidden" name="projectId" value={project.id} />
                  {project.archived_at && <input type="hidden" name="unarchive" value="1" />}
                  <ActionButton
                    variant="outline"
                    size="sm"
                    pendingLabel={project.archived_at ? "Unarchiving..." : "Archiving..."}
                  >
                    {project.archived_at ? "Unarchive" : "Archive"}
                  </ActionButton>
                </form>
                {project.rejected_at && (
                  <form action={unrejectProject}>
                    <input type="hidden" name="projectId" value={project.id} />
                    <ActionButton variant="outline" size="sm" pendingLabel="Restoring...">
                      Restore (un-reject)
                    </ActionButton>
                  </form>
                )}
                {project.banned_at && (
                  <form action={unbanProject}>
                    <input type="hidden" name="projectId" value={project.id} />
                    <ActionButton variant="outline" size="sm" pendingLabel="Lifting...">
                      Lift ban
                    </ActionButton>
                  </form>
                )}
              </div>}

              {!isReal && !project.rejected_at && (
                <div className={DIVIDER}>
                  <h3 className="hc-heading text-sm">Reject project</h3>
                  <p className="hc-caption mb-2 mt-1 text-xs">
                    Removes this project from LOADOUT. No message is sent to the builder. Reversible. This is
                    not a builder ban: propose that from the{" "}
                    <TextLink href={`/players/${project.user_id}`}>builder page</TextLink>.
                  </p>
                  <form action={rejectProject} className="flex flex-col gap-2">
                    <input type="hidden" name="projectId" value={project.id} />
                    <Input aria-label="Reason" name="reason" required placeholder="Reason" />
                    <div>
                      <ActionButton
                        variant="danger"
                        size="sm"
                        pendingLabel="Rejecting..."
                        confirm="Reject this project?"
                      >
                        Reject project
                      </ActionButton>
                    </div>
                  </form>
                </div>
              )}

              {!isReal && !project.banned_at && (
                <div className={DIVIDER}>
                  <h3 className="hc-heading text-sm">Ban project (permanent)</h3>
                  <p className="hc-caption mb-2 mt-1 text-xs">
                    Permanently bans this project: it can never be shipped again and is hidden everywhere.
                    Different from a reject. Reversible by staff.
                  </p>
                  <form action={banProject} className="flex flex-col gap-2">
                    <input type="hidden" name="projectId" value={project.id} />
                    <Input aria-label="Reason for the ban" name="reason" required placeholder="Reason for the ban" />
                    <div>
                      <ActionButton
                        variant="danger"
                        size="sm"
                        icon="private"
                        pendingLabel="Banning..."
                        confirm="Permanently ban this project? It can never be shipped again."
                      >
                        Ban project
                      </ActionButton>
                    </div>
                  </form>
                </div>
              )}

              {canDeflate && (
                <div className={DIVIDER}>
                  <h3 className="hc-heading text-sm">Correct approved hours</h3>
                  <p className="hc-caption mb-2 mt-1 text-xs">
                    Changes credited hours after approval, up or down, e.g. when a spot check found an over-claim
                    or more work.{" "}
                    {correction.length > 1 && "Fill in only the people who should change. A teammate can keep at most what they claimed. "}
                    {isReal ? (
                      <>
                        Lowering takes back the Ore ({ORE_PER_HOUR} Ore an hour) that is still unspent; raising credits the
                        difference. Pending orders are not cancelled. The builder is told, with your reason, which is
                        also written on that person&apos;s ledger entry when Ore moves.
                      </>
                    ) : (
                      <>
                        Fill in the new hours only for the people who should change, a blank box leaves that person alone.
                        Lowering takes their Ore back down to what the new hours are worth ({ORE_PER_HOUR} Ore an hour) and
                        cancels any pending order that can no longer be covered. Raising credits the difference. No message
                        is sent.
                      </>
                    )}
                  </p>
                  <form action={deflateProjectHours} className="flex flex-col gap-2">
                    <input type="hidden" name="projectId" value={project.id} />
                    {isReal ? (
                      <div className="flex flex-col gap-1.5">
                        {correction.map((person) => (
                          <label key={person.id} className="flex items-center gap-2 text-sm">
                            <Input name={correction.length > 1 ? `hours_${person.id}` : "hours"} type="number" step="any" min="0" max={correction.length > 1 ? person.claimed : undefined} required={correction.length === 1} placeholder="New hours" className="w-32" />
                            <span>
                              {correction.length > 1 && person.name}
                              <span className="hc-caption">
                                {correction.length > 1 ? ` (claimed ${person.claimed}h, now ${person.hours}h)` : `approved total, now ${person.hours}h of ${person.claimed}h claimed`}
                              </span>
                            </span>
                          </label>
                        ))}
                      </div>
                    ) : (
                      <div className="flex flex-col gap-1.5">
                        <label className="flex items-center gap-2 text-sm">
                          <Input name="hours_owner" type="number" step="any" min="0" placeholder="New hours" className="w-32" />
                          <span>
                            {project.users ? ownerName(null) : project.user_id}
                            <span className="hc-caption"> (builder, now {project.approved_hours ?? totalHours}h)</span>
                          </span>
                        </label>
                        {collaborators
                          .filter((c) => c.status === "accepted" && Number(c.approved_hours) > 0)
                          .map((c) => (
                            <label key={c.id} className="flex items-center gap-2 text-sm">
                              <Input name={`hours_${c.id}`} type="number" step="any" min="0" placeholder="New hours" className="w-32" />
                              <span>
                                {c.users ? builderNameFor(access, c.users) : c.user_id}
                                <span className="hc-caption"> (teammate, now {Number(c.approved_hours)}h)</span>
                              </span>
                            </label>
                          ))}
                      </div>
                    )}
                    <Textarea
                      aria-label="Reason"
                      name="reason"
                      required
                      rows={2}
                      placeholder="Reason"
                    />
                    <div>
                      <ActionButton
                        variant="danger"
                        size="sm"
                        pendingLabel="Saving..."
                        confirm="Change this project's hours? This adjusts Ore immediately."
                      >
                        Change hours
                      </ActionButton>
                    </div>
                  </form>
                </div>
              )}
            </Card>
          )}

        </div>
      </div>
    </div>
  );
}
