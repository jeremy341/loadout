/* eslint-disable @next/next/no-img-element */
import { Suspense, type CSSProperties, type ReactNode } from "react";
import { precheckView, type PrecheckView } from "@/reviewer-dash/lib/precheck";
import { ageShipDate } from "@/reviewer-dash/lib/shipAge";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requirePage, requireGuidelinesAck } from "@/reviewer-dash/lib/guard";
import { draftForShip } from "@/lib/platform/review-draft";
import { decryptPII } from "@/lib/platform/pii-crypto";
import { builderDetailsView, builderNameFor, canSeeBuilderPII, viewerIsOnProject, withoutReviewerNotes, slackIdFromActorName } from "@/reviewer-dash/lib/reviewAccess";
import { PASSED_ON_HREF, shipVisibility } from "@/reviewer-dash/lib/shipVisibility";
import {
  getProject,
  REVIEW_LOCK_MS,
  firstPassAccess,
  turnedNineteenSinceShipping,
  listCollaboratorsForProject,
  getFirstPassAuditNote, getFirstPassFieldAnswers, getFirstPassPersonAi,
  listProjectNotes,
  nextReviewId,
  reviewQueueIds,
} from "@/reviewer-dash/lib/db";
import { mayShowBan, mayShowHold, mayShowVerdictForm, sendBackRefusal, unshipRefusal } from "@/reviewer-dash/lib/reviewGates";
import { nextReviewArgs, nextReviewHref } from "@/reviewer-dash/lib/reviewNext";
import { parseAuditNote } from "@/reviewer-dash/lib/auditNote";
import { fetchCommits } from "@/reviewer-dash/lib/commits";
import { attachCommitEvidence } from "@/reviewer-dash/lib/commitEvidence";
import { fetchBomRows } from "@/reviewer-dash/lib/bom";
import { fetchHackatimeReportsForProject, fetchLapsesForProject, type HackatimeContributor } from "@/reviewer-dash/lib/hackatime";
import { hackatimeSummaryText, hackatimeTimeText } from "@/reviewer-dash/lib/hackatimeEvidence";
import { yswsShipsForReview } from "@/reviewer-dash/lib/ysws";
import { renderMarkdown } from "@/reviewer-dash/lib/markdown";
import { computeClaimedHours, hoursAndMinutes, realShipClaim, round1, timeSplit } from "@/reviewer-dash/lib/hours";
import { isAllowedImageSrc, isSafeUrl } from "@/reviewer-dash/lib/safeUrl";
import { githubRepoOwnerProfile } from "@/reviewer-dash/lib/githubRepoOwner";
import { ErasureCallout } from "@/reviewer-dash/app/_components/ErasureNotice";
import { erasureNotices } from "@/lib/platform/erasure-notice";
import { ReviewForm } from "@/reviewer-dash/app/_components/ReviewForm";
import { ReviewClosed } from "@/reviewer-dash/app/_components/ReviewClosed";
import { lastApprovalAt, newWorkCheck, secondsSince } from "@/reviewer-dash/lib/sinceApproval";
import { listDeskBirthdays, listDeskPeople } from "@/lib/platform/review-data";
import { FirstPassCard } from "@/reviewer-dash/app/_components/FirstPassCard";
import {
  beginReviewClaim,
  rerunShipEvidence,
  sendBackToFirstPass,
  continueWithoutFraudScore,
  unshipProject,
  toggleProjectPeak,
  holdReview,
  releaseReviewHold,
  removeReviewerPay,
  extendDeadline,
} from "@/reviewer-dash/app/actions";
import { listTeamMacros } from "@/lib/platform/team-macros-data";
import { isRealId, loadReal } from "@/reviewer-dash/lib/real";
import { ageExceptionReason } from "@/lib/platform/records-data";
import { db } from "@/lib/platform/db";
import { pendingFirstPassPay } from "@/lib/platform/payout-removal";
import { reviewDetailState } from "@/lib/platform/hackatime/review-evidence";
import { hasSelfReviewGrant } from "@/lib/platform/self-review";
import { submissionDeadline, utcLabel } from "@/lib/platform/submission-deadline";
import { listReviewFields } from "@/lib/platform/review-fields-data";
import { approvesWithoutFraudScore } from "@/lib/platform/fraud/config";
import { noFraudScore } from "@/lib/platform/fraud/no-score";
import { fieldsForTrack } from "@/lib/platform/review-fields";
import { ClampText } from "@/reviewer-dash/app/_components/ClampText";
import { journalPhotos } from "@/reviewer-dash/lib/journalPhotos";
import type { AiSplit } from "@/reviewer-dash/app/_components/AiSplitNotice";
import { aiSuggestion, teamAiHours } from "@/reviewer-dash/lib/aiSuggestion";
import { overlapOf } from "@/reviewer-dash/lib/overlap";
import { aiFinding, approvedFinding, precheckFindings } from "@/reviewer-dash/lib/noteWording";
import { latestPerKind } from "@/lib/platform/fraud/checks";
import { checkDismissals } from "@/lib/platform/fraud/evidence-flags-data";
import { PERSON_CUT_REASON } from "@/lib/platform/team-credit";
import { checkAsOf, shipChecksForSeq } from "@/lib/platform/fraud/checks";
import { doubleDipCheck } from "@/reviewer-dash/lib/doubleDipCheck";
import { FraudNote } from "@/reviewer-dash/app/_components/FraudNote";
import { DoubleDipBanner } from "@/reviewer-dash/app/_components/DoubleDipBanner";
import { ChecksToLookAt, FraudChecksPanel } from "@/reviewer-dash/app/_components/FraudChecksPanel";
import { ReviewPipelineSteps } from "@/reviewer-dash/app/_components/ReviewPipelineSteps";
import { SecondPassChecklist } from "@/reviewer-dash/app/_components/SecondPassChecklist";
import type { Track } from "@/lib/platform/progress";
import { ReviewDetailTabs } from "@/reviewer-dash/app/_components/ReviewDetailTabs";
import { QueueBackLink } from "../QueueMemory";
import { ReviewSplit } from "./ReviewSplit";
import { ReviewShortcuts } from "./ReviewShortcuts";
import "@/reviewer-dash/app/_ui/review-desk.css";
import { getStaffSettings } from "@/reviewer-dash/lib/db";
import { ReviewHeartbeat } from "@/reviewer-dash/app/_components/ReviewHeartbeat";
import { FitGatePanel } from "@/reviewer-dash/app/_components/FitGatePanel";
import { ProjectRecordSummary } from "@/reviewer-dash/app/_components/ProjectRecordSummary";
import { activeReviewClaim } from "@/reviewer-dash/lib/reviewClaimState";
import { ProjectNotes } from "@/reviewer-dash/app/_components/ProjectNotes";
import { JournalShareLink } from "@/reviewer-dash/app/_components/JournalShareLink";
import { shareState } from "@/lib/platform/journal-share-data";
import { TrackBadge, TypeBadge, ShipBadges, StatusBadge } from "@/reviewer-dash/app/_components/ProjectBadges";
import { CardSkeleton } from "@/reviewer-dash/app/_components/Loading";
import { slackHandle } from "@/reviewer-dash/lib/slack";
import { staffName } from "@/reviewer-dash/lib/staffName";
import { unshipWarning } from "@/reviewer-dash/lib/unship";
import {
  ActionButton,
  Badge,
  ButtonLink,
  Callout,
  Card,
  CardHeader,
  CountBadge,
  DescriptionList,
  Details,
  EmptyState,
  Flash,
  Icon,
  Mono,
  Muted,
  Table,
  TextLink,
  Textarea,
  buttonClass,
  formatDateTime,
  type GlyphName,
} from "@/reviewer-dash/app/_ui/ui";
import Tabs from "@/reviewer-dash/app/_ui/Tabs";
import { Await } from "./Await";

// The desk statuses a re-run of the evidence is offered for (review-decisions.ts RERUN_STATUSES, in the desk's words).
const RERUN_STAGES = ["shipped", "fraud_review", "second_review"];

export const metadata = { title: "Review desk" };
export const dynamic = "force-dynamic";

function ageFrom(bday: string | null | undefined): number | null {
  if (!bday) return null;
  const b = new Date(bday);
  if (isNaN(b.getTime())) return null;
  const now = new Date();
  let a = now.getFullYear() - b.getFullYear();
  const m = now.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < b.getDate())) a--;
  return a;
}

function ago(iso: string | null): string {
  if (!iso) return "unknown";
  const d = Math.max(0, Date.now() - new Date(iso).getTime());
  const days = Math.floor(d / 86_400_000);
  if (days >= 1) return `${days}d ago`;
  const hrs = Math.floor(d / 3_600_000);
  if (hrs >= 1) return `${hrs}h ago`;
  return `${Math.floor(d / 60_000)}m ago`;
}

// A titled block of free text the builder (or the system) attached to the ship.
function NoteCallout({
  tone,
  icon,
  title,
  children,
}: {
  tone: "warning" | "danger" | "info" | "success" | "neutral";
  icon: GlyphName;
  title: ReactNode;
  children: ReactNode;
}) {
  return (
    <Callout tone={tone} icon={icon}>
      <p className="font-bold">{title}</p>
      <div className="mt-1 whitespace-pre-wrap break-words">{children}</div>
    </Callout>
  );
}

// The two parts of logged time, told apart by pattern as well as colour: tracked time is solid, journals are stripes on the sunken track.
// The legend swatches below use the same fills, and each row also names its source and its hours.
const HOURS_FILL: Record<"tracked" | "journals", CSSProperties> = {
  tracked: { background: "var(--chart-1)" },
  journals: { background: "repeating-linear-gradient(135deg, var(--chart-2) 0 2px, transparent 2px 5px)", boxShadow: "inset 0 0 0 1px var(--chart-2)" },
};

export default async function ReviewDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const access = await requirePage("reviewer");
  // Await the gate before the ship is read or the page streams. The actions re-check it on their own too.
  await requireGuidelinesAck(access);
  const viewer = access.session.slackId;
  const canSecondPass = access.canSecondPass;
  // Gates the "AI time" tab: owner or second-pass reviewer, either stage.
  const canViewAiTime = access.isOwner || canSecondPass;
  const { id } = await params;
  const { error, ok } = await searchParams;
  const projectId = Number(id);
  if (!Number.isFinite(projectId)) notFound();

  const [staffSettings, data, allCollaborators, allNotes] = await Promise.all([
    getStaffSettings(access.session.personId),
    getProject(projectId),
    listCollaboratorsForProject(projectId),
    listProjectNotes(projectId),
  ]);
  if (!data) notFound();
  const { project: p, journals } = data;
  // A reviewer restricted to one queue can't open a project from the other, and a ship in second review or waiting for its
  // fraud score belongs to final reviewers, integrity reviewers and owners (so the first-pass triage notes never reach anyone
  // else). Both read the same as a missing project. The first-pass reviewer of such a ship goes back to the queue instead.
  const visibility = shipVisibility(access, { kind: p.kind, status: p.status, passedByViewer: slackIdFromActorName(p.first_pass_by) === viewer });
  if (visibility === "missing") notFound();
  if (visibility === "passed_on") redirect(PASSED_ON_HREF);
  // First pass: a project reserved for another reviewer can't be opened (owners
  // and full_queue reviewers exempt). The queue greys it out, this covers
  // someone typing the URL. See lib/reviewAssignment.ts.
  if (p.status === "shipped" && !access.canOpenFullQueue) {
    const gate = await firstPassAccess(projectId, viewer, false);
    if (!gate.ok) redirect(`/review?error=${encodeURIComponent(gate.message)}`);
  }
  const isFinalStage = p.status === "second_review";
  // A first-pass reviewer proposing a ban goes straight to a full ReviewForm confirm/overturn by a different
  // canSecondPass reviewer (see the isProposedBan gate in reviewProject).
  const isProposedBan = isFinalStage && p.first_pass_verdict === "banned";
  // A ship in second_review is either a proposed ban or waiting for a final verdict. A real ship reaches it when its fraud score
  // advances it; there is no human triage gate. Sample ships keep their old not-fraud marker from the fixture data.
  const isReal = isRealId(p.id);
  const secondPassStage = isFinalStage && !isProposedBan && (isReal || p.second_pass_verdict === "not_fraud");
  // Nobody reviews a project they own or collaborate on, owners included (the actions refuse it too, see authorize in
  // actions-review.ts). The form is also hidden from an owner set to not review.
  // Matched by Person id and by handle, so it holds for real ships and sample ones alike.
  const isProjectOwner = viewerIsOnProject(access, p, []);
  // Someone who left the team still has their own journal entries here.
  const wroteJournal = isRealId(p.id) && journals.some((j) => j.user_id === access.session.personId);
  const isOwn = isProjectOwner || wroteJournal || viewerIsOnProject(access, p, allCollaborators);
  // Other reviewers' words about the builder's own work (past review notes, staff notes, the first reviewer's note) are not shown to
  // the builder or a collaborator; the verdicts themselves still are.
  const reviewAudits = isOwn ? withoutReviewerNotes(data.reviewAudits) : data.reviewAudits;
  const notes = isOwn ? [] : allNotes;
  const isHeld = !!p.hold_at;
  // hold_by is stored as "Name (handle)" (see holdReview in app/actions.ts).
  // Only the reviewer who set it (or an owner) may release it.
  const heldByMe = isHeld && p.hold_by?.match(/\(([^)]+)\)\s*$/)?.[1] === viewer;
  const shelved = p.archived_at ? "archived" : p.rejected_at ? "rejected" : null;
  const gateShip = { status: p.status, isReal, isHeld, isBanned: !!p.banned_at, isShelved: !!shelved, isOwn, isProposedBan };
  const deskShip = isReal ? (await loadReal()).shipFor(p.id) : null;
  const finalReviewer = access.isOwner || access.canSecondPass;
  // A software ship that has no fraud score and will get none (lib/platform/fraud/no-score.ts). Said on the desk at every stage
  // after the first pass, and the button shows to the people the action accepts.
  const noScoreComing = approvesWithoutFraudScore();
  const unscored = !!deskShip && ["fraud_review", "second_review", "approved"].includes(p.status) && (await noFraudScore(db(), deskShip));
  const canSkipScore = unscored && noScoreComing && p.status === "fraud_review" && finalReviewer && access.isReviewer && !isOwn;
  // At any other time an owner may still move it on, with a reason, from Actions (review-decisions.ts maySkipFraudScore).
  const ownerSkipsScore = !noScoreComing && deskShip?.kind === "software" && p.status === "fraud_review" && access.isOwner && !isOwn && !isHeld && !shelved;
  // The age rules count from the first ship, as the server does (review-actions.ts), so a re-ship never hides the justification field.
  const firstShippedAt = ageShipDate(p);

  // ---- Read-only evidence lookups. Hackatime and Lapse come from stored rows; only the YSWS archive may be external.
  const hackatimeSources: HackatimeContributor[] = [
    {
      userId: p.user_id,
      name: p.users?.display_name ?? p.user_id,
      sampleIdentity: p.users?.slack_id,
      sampleProjectNames: p.hackatime_projects ?? [],
    },
    ...allCollaborators
      .filter((c) => c.status === "accepted")
      .map((c) => ({
        userId: c.user_id,
        name: c.users?.display_name ?? c.user_id,
        sampleIdentity: c.users?.slack_id,
        sampleProjectNames: c.hackatime_projects ?? [],
      })),
  ];
  const acceptedCollaborators = allCollaborators.filter((c) => c.status === "accepted");
  // Everyone on a real ship: the current team, and anyone who left it but still has an entry here.
  const onTeam = new Set([p.user_id, ...acceptedCollaborators.map((c) => c.user_id)]);
  const personIds = isReal ? [...new Set([...onTeam, ...journals.map((j) => j.user_id)])] : [];
  const former = personIds.filter((id) => !onTeam.has(id));
  // The team table: everyone on the ship, with their age. Real team ships only.
  const summaryIds = isReal && personIds.length > 1 ? personIds : [];

  // None of these reads depends on another, so they run together.
  const [realDraft, selfReviewing, firstPassPay, erasure, ageException, hackatimeReports, shipChecks, formerPeople, birthdays, allReviewFields, dismissals, share] = await Promise.all([
    isReal ? draftForShip(p.id) : undefined,
    // An owner can lift the own-ship rule for a named reviewer for a few days (Admins page). It covers the first pass only, on a
    // real ship; every other action here still treats the ship as their own.
    isOwn && isReal && p.status === "shipped" && access.isReviewer ? hasSelfReviewGrant(access.session.personId) : false,
    // Pending first-pass pay a final reviewer can still take back while the ship waits for the final pass.
    deskShip && (isFinalStage || p.status === "fraud_review") && finalReviewer && !isOwn ? pendingFirstPassPay(db(), deskShip.id, deskShip.firstPassBy) : null,
    isReal ? erasureNotices([p.id], { viewerId: access.session.personId }).then((notices) => notices.get(p.id)) : undefined,
    // An owner's recorded exception, shown with the age warning. The builder and their team never see it.
    deskShip && !isOwn && turnedNineteenSinceShipping(p.users?.birthday, firstShippedAt) ? ageExceptionReason(deskShip.owner.id, deskShip.id) : null,
    fetchHackatimeReportsForProject(p.id, hackatimeSources),
    isReal ? shipChecksForSeq(p.id) : { current: [], earlier: [] },
    former.length > 0 ? listDeskPeople(former) : new Map<string, { displayName: string }>(),
    summaryIds.length > 0 ? listDeskBirthdays(summaryIds) : new Map<string, Date | null>(),
    isReal ? listReviewFields() : [],
    isReal ? checkDismissals(p.id) : ({} as Awaited<ReturnType<typeof checkDismissals>>),
    // The journal share link, for owners and final reviewers only, on a real ship that is not banned (the public page refuses one).
    isReal && !p.banned_at && finalReviewer ? shareState(p.id) : null,
  ]);
  const ownBlocked = isOwn && !selfReviewing;
  // A ban proposal is decided by someone other than the person who made it, unless they are an owner.
  const ownProposal = isProposedBan && !access.isOwner && deskShip?.proposedBanBy === access.session.personId;
  // Someone who passed it at first pass leaves the final verdict to another reviewer, unless they are an owner.
  const ownPass = secondPassStage && !access.isOwner && slackIdFromActorName(p.first_pass_by) === viewer;
  const canReview = !ownPass && mayShowVerdictForm(access, { ...gateShip, isOwn: ownBlocked, secondPassStage, ownProposal });
  const finalStageVerdict = secondPassStage || isProposedBan;
  const canBan = mayShowBan(access, finalStageVerdict);
  const deadline = submissionDeadline();
  const canExtend = !!deskShip && !!deadline && access.isOwner && !isOwn && !p.banned_at;
  // Reviewer-side unship and send back show by the same rules the actions enforce (reviewGates.ts): owners and final reviewers,
  // never on your own project or while a hold is set, and an owner only for a real ship (mayUnship checks it again there).
  const unshipNote =
    unshipRefusal(access, gateShip) === null
      ? isReal && p.status === "approved"
        ? "This project is approved. Unshipping sends it back to draft, takes back the Ore it earned and clears the review, so it starts again from the first pass."
        : unshipWarning(p.status)
      : null;
  const canSendBack = sendBackRefusal(access, gateShip) === null && canReview;
  // Viewing must never reserve a project; only an explicit POST may claim it.
  const currentClaim = activeReviewClaim(p, Date.now(), REVIEW_LOCK_MS);
  const hasActiveClaim = currentClaim === viewer;
  const claimedByOther = currentClaim && currentClaim !== viewer ? currentClaim : null;

  // So the final reviewer starts from what the first reviewer already wrote instead of a blank form. They can still edit or
  // overturn any of it.
  const firstPassAuditNote = isFinalStage && p.first_pass_by ? await getFirstPassAuditNote(projectId) : null;

  const hackatimeByUser = new Map(hackatimeReports.map((person) => [person.userId, person.report]));
  const hackatimeProjectNames = [...new Set(hackatimeReports.flatMap((person) => person.report.projectNames))];
  const lapsesPromise = fetchLapsesForProject(p.id);
  const commitsPromise = fetchCommits(p.repo_url).then((commits) => attachCommitEvidence(commits, p.id));
  const yswsPromise = yswsShipsForReview(p.users?.slack_id, p.repo_url, p.demo_url);
  const ownerHandlePromise = slackHandle(p.users?.slack_id);
  // A real ship carries the double-dip check saved when it was submitted; a sample ship carries its note on the row.
  const dipPromise = isReal ? doubleDipCheck(p.id) : Promise.resolve(undefined);
  // Hardware ships carry a bill of materials; reviewers read its parts alongside the stored Lapse links.
  const bomPromise = p.kind === "hardware" && p.bom_url ? fetchBomRows(p.bom_url) : null;
  const claimHandlePromise = claimedByOther ? slackHandle(claimedByOther) : null;
  const stageNow = isFinalStage ? "second_review" : "shipped";
  const nextArgs = nextReviewArgs(access, viewer, p.id, stageNow);
  const nextPromise = nextReviewId(nextArgs).then((next) => nextReviewHref(next, stageNow, isProposedBan));
  const queuePromise = reviewQueueIds({ ...nextArgs, currentId: p.id });

  // approved_hours is a reviewer's per-entry deflation set from the Journals
  // tab (see setJournalHours in app/actions.ts). null means "use the builder's
  // own claimed hours for this entry". Every total below derives from it, so
  // deflating one entry changes the whole page's totals.
  const sumHours = (rows: typeof journals, approved: boolean) =>
    round1(rows.reduce((s, j) => s + (Number(approved ? (j.approved_hours ?? j.hours) : j.hours) || 0), 0));
  const ownerJournals = journals.filter((j) => j.user_id === p.user_id);
  const journalHours = sumHours(journals, true);
  const rawJournalHours = sumHours(journals, false);
  const hasHackatimeData = hackatimeReports.some((person) => person.report.totalSeconds !== null);
  const hackatimeTotalSeconds = hackatimeReports.reduce((sum, person) => sum + (person.report.totalSeconds ?? 0), 0);
  const hackatimeSummary = hackatimeSummaryText(hackatimeReports);
  // Evidence hours are display-only; claimed hours and verdict defaults keep their existing inputs.
  // A real ship's claim is the platform's: on an update ship, the earlier ship counts at what was approved for it.
  const realClaim = isReal ? realShipClaim(Number(p.prior_approved_hours) || 0, journals) : null;
  const hours = realClaim
    ? realClaim.claimed
    : computeClaimedHours({ hackatimeSeconds: p.hackatime_seconds, kind: p.kind, ownerUserId: p.user_id, journals });
  const journalDeflatedHours = realClaim ? realClaim.deflated : Math.max(0, round1(rawJournalHours - journalHours));
  // Hours and minutes are shown from the unrounded sums: rounding to a tenth first turns 1h 15m into 1h 18m.
  // What the screen calls "logged" is what the builder logged, before any cut. What is credited stays `hours`.
  const exactSum = (rows: typeof journals) => rows.reduce((s, j) => s + (Number(j.hours) || 0), 0);
  const loggedHours = computeClaimedHours({ hackatimeSeconds: p.hackatime_seconds, kind: p.kind, ownerUserId: p.user_id, journals, raw: true, exact: true });
  const split = timeSplit({
    loggedHours,
    journalHours: exactSum(journals.filter((j) => !j.tracked)),
    hardware: p.kind === "hardware",
    hackatimeHours: hasHackatimeData ? hackatimeTotalSeconds / 3600 : null,
  });
  const payoutHours = hours;
  // An update ship is read from the last approval on: tracked time and the AI split count only what is new since.
  const approvedOn = isReal && Number(p.prior_approved_hours) > 0 ? lastApprovalAt(reviewAudits) : null;
  const fraudyNow = shipChecks.current.find((row) => row.kind === "fraudy" && row.status !== "error") ?? null;
  const aiTimeCheck = approvedOn ? newWorkCheck(fraudyNow, await checkAsOf(p.id, "fraudy", new Date(approvedOn))) : fraudyNow;
  const sinceDate = approvedOn ? new Date(approvedOn).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : "";
  const trackedSince = (userId: string): number | null => {
    const report = hackatimeByUser.get(userId);
    return approvedOn && report && report.totalSeconds !== null ? round1(secondsSince(report.days, approvedOn) / 3600) : null;
  };
  const precheckRow = shipChecks.current.find((row) => row.kind === "precheck") ?? null;

  const collaboratorHours = acceptedCollaborators.map((c) => {
    const cJournalHours = sumHours(journals.filter((j) => j.user_id === c.user_id), true);
    const cSeconds = hackatimeByUser.get(c.user_id)?.totalSeconds;
    const cHackatimeHours = cSeconds == null ? null : round1(cSeconds / 3600);
    return {
      id: c.id,
      userId: c.user_id,
      name: builderNameFor(access, c.users, { fallback: c.user_id }),
      hackatime: hackatimeByUser.get(c.user_id),
      journalHours: exactSum(journals.filter((j) => j.user_id === c.user_id)),
      claimedHours: cHackatimeHours !== null && cHackatimeHours > 0 ? cHackatimeHours : cJournalHours,
    };
  });
  // Per-person hours on a real team ship: everyone with an entry on this ship, a former teammate too, so the boxes add up to it.
  // hours is what the entries keep now; most also counts back what an earlier box took off.
  const fresh = journals.filter((j) => !j.earlier_ship);
  const keptOf = (j: (typeof journals)[number]) => Number(j.approved_hours ?? j.hours) || 0;
  const mostOf = (j: (typeof journals)[number]) => (j.deflation_reason === PERSON_CUT_REASON ? Number(j.hours) || 0 : keptOf(j));
  const hoursOf = (rows: typeof fresh, read: (j: (typeof journals)[number]) => number) => round1(rows.reduce((sum, j) => sum + read(j), 0));
  const names = new Map<string, string>();
  for (const userId of personIds) {
    const mate = allCollaborators.find((c) => c.user_id === userId);
    const base = userId === p.user_id
      ? builderNameFor(access, p.users, { fallback: userId })
      : onTeam.has(userId)
        ? builderNameFor(access, mate?.users, { fallback: userId })
        : `${formerPeople.get(userId)?.displayName || "Teammate"} (left the team)`;
    const taken = [...names.values()].filter((name) => name === base || name.startsWith(`${base} #`)).length;
    names.set(userId, taken === 0 ? base : `${base} #${taken + 1}`);
  }
  const nameOf = (userId: string) => names.get(userId) ?? userId;
  const teamRows = isReal
    ? [...new Set([p.user_id, ...acceptedCollaborators.map((c) => c.user_id), ...fresh.map((j) => j.user_id)])]
        .map((personId) => {
          const own = fresh.filter((j) => j.user_id === personId);
          return { personId, name: nameOf(personId), claimed: hoursOf(own, (j) => Number(j.hours) || 0), hours: hoursOf(own, keptOf), most: hoursOf(own, mostOf) };
        })
        .filter((person) => person.most > 0)
    : [];
  const teamAiStart = teamRows.length < 2
    ? {}
    : finalStageVerdict
      ? Object.fromEntries(Object.entries(await getFirstPassPersonAi(projectId)).map(([personId, minutes]) => [personId, round1(minutes / 60)]))
      : teamAiHours(aiTimeCheck, teamRows);
  // The check's own figure, shown in an empty AI box. Someone the check did not see has none.
  const checkAi = teamAiHours(aiTimeCheck, teamRows);
  const checkedIds = new Set(((aiTimeCheck?.detail as { people?: { personId: string; humanSeconds: number; aiSeconds: number }[] } | null)?.people ?? []).filter((row) => row.humanSeconds + row.aiSeconds > 0).map((row) => row.personId));
  const teamHours = teamRows.map((person) => ({
    ...person,
    aiStart: (teamAiStart as Record<string, number>)[person.personId],
    aiCheck: !isOwn && checkedIds.has(person.personId) ? (checkAi[person.personId] ?? 0) : undefined,
  }));
  const summaryRows = summaryIds.map((personId) => {
    const born = birthdays.get(personId)?.toISOString().slice(0, 10) ?? "";
    const age = ageFrom(born);
    const own = journals.filter((j) => j.user_id === personId);
    const checked = ((aiTimeCheck?.detail as { people?: { personId: string; humanSeconds: number; aiSeconds: number }[] } | null)?.people ?? []).find((row) => row.personId === personId);
    const seen = checked ? checked.humanSeconds + checked.aiSeconds : 0;
    return {
      personId,
      name: nameOf(personId),
      claimed: hoursOf(own.filter((j) => !j.earlier_ship), (j) => Number(j.hours) || 0),
      earlier: hoursOf(own.filter((j) => j.earlier_ship), (j) => Number(j.hours) || 0),
      tracked: trackedSince(personId) !== null ? `${trackedSince(personId)}h new` : hackatimeTimeText(hackatimeByUser.get(personId)),
      ai: isOwn ? undefined : seen > 0 ? `${Math.round((checked!.aiSeconds / seen) * 100)}%` : "not checked",
      age,
      ageWarning: age === null || age < 13 || age > 18 || turnedNineteenSinceShipping(born, firstShippedAt),
      hours: hoursOf(own.filter((j) => !j.earlier_ship), keptOf),
    };
  });
  // The owners' review questions for this ship's track (Review settings, Review fields). Answers go on a real ship's verdict only.
  const reviewFields = isReal ? fieldsForTrack(allReviewFields, p.track ?? null) : [];
  // The final pass starts from the first reviewer's answers to them.
  const firstAnswers = finalStageVerdict && reviewFields.length > 0 ? await getFirstPassFieldAnswers(projectId) : {};
  // Legal name for owners/final reviewers only (builderNameFor); a first-pass
  // reviewer sees the Slack handle or display name.
  const ownerNameFor = (handle: string | null) => builderNameFor(access, p.users, { handle, fallback: p.user_id });
  const contributorsFor = (ownerName: string) => [
    { userId: p.user_id, name: ownerName, hackatime: hackatimeByUser.get(p.user_id), journalHours: exactSum(ownerJournals) },
    ...collaboratorHours,
  ];

  // first_pass_hours is a Postgres numeric column the driver returns as a
  // string, so it has to go through Number() before any hours math.
  const suggestion = isProposedBan
    ? null
    : aiSuggestion({ check: aiTimeCheck, claimed: payoutHours, prior: Number(p.prior_approved_hours) || 0, people: teamRows.length || 1 });
  // Hours another approval already covered. Not shown to someone on the project, and not on a ban proposal.
  const flagged = (kind: string) => (isOwn || isProposedBan ? undefined : latestPerKind(shipChecks.current).find((row) => row.kind === kind && row.status === "flagged"));
  const dipRow = flagged("double-dip");
  const aiRow = flagged("fraudy");
  const overlap = isProposedBan || isOwn || (dipRow && dismissals[`check:${dipRow.id}`]) ? null : overlapOf(await dipPromise);
  const findings = [
    ...(dipRow && overlapOf(await dipPromise) ? [approvedFinding(`check:${dipRow.id}`, overlapOf(await dipPromise)!.where)] : []),
    ...(aiRow ? [aiFinding(`check:${aiRow.id}`)] : []),
    ...precheckFindings(flagged("precheck")),
  ].map((finding) => ({ ...finding, dismissed: dismissals[finding.id] }));
  const splitDetail = aiTimeCheck?.detail as { humanSeconds?: unknown; aiSeconds?: unknown } | null | undefined;
  // Never shown to someone on the project: the check is the reviewers' evidence.
  // A team's cut is worked out person by person, from each one's own checked time.
  const teamAi = teamRows.length > 1 ? teamAiHours(aiTimeCheck, teamRows) : {};
  const offOf = (aiHours: number) => round1((aiHours * 2) / 3);
  const teamOff = offOf(Object.values(teamAi).reduce((sum, ai) => sum + ai, 0));
  const aiSplit: AiSplit | null | undefined = !isReal || isOwn ? undefined : aiTimeCheck
    ? {
        humanSeconds: Number(splitDetail?.humanSeconds) || 0,
        aiSeconds: Number(splitDetail?.aiSeconds) || 0,
        off: suggestion ? round1(payoutHours - suggestion.hours) : teamOff > 0 ? teamOff : null,
      }
    : null;
  const formDefaultHours =
    secondPassStage && p.second_pass_hours != null
      ? Number(p.second_pass_hours)
      : isFinalStage && p.first_pass_hours != null
        ? Number(p.first_pass_hours)
        : payoutHours;
  const firstPassAudit = firstPassAuditNote ? parseAuditNote(firstPassAuditNote) : null;

  const ageFlag = turnedNineteenSinceShipping(p.users?.birthday, firstShippedAt);

  // ---- Builder details for the eligibility check.
  // Builder PII is shown from plaintext today: no stored column is encrypted yet (see lib/platform/pii-crypto.ts). decryptPII
  // passes plaintext through, so this reads the same either way.
  // Name/email/birth date/address are for final reviewers and owners only
  // (canSeeBuilderPII); a first-pass reviewer gets the age plus "on file" /
  // "missing" per field, and for them only the birthday is even decrypted.
  const u = p.users as
    | {
        first_name?: string | null;
        last_name?: string | null;
        real_name?: string | null;
        email?: string | null;
        birthday?: string | null;
        address_line1?: string | null;
        address_line2?: string | null;
        address_city?: string | null;
        address_state?: string | null;
        address_country?: string | null;
        address_postal?: string | null;
      }
    | null
    | undefined;
  const privileged = canSeeBuilderPII(access);
  const dec = (v: string | null | undefined) => decryptPII(v) || "";
  const present = (v: string | null | undefined) => (v ? "x" : "");
  const pii = privileged ? dec : present;
  const birthday = dec(u?.birthday);
  const country = pii(u?.address_country);
  const builderView = builderDetailsView(access, isFinalStage, {
    fullName:
      [pii(u?.first_name), pii(u?.last_name)].filter(Boolean).join(" ") ||
      (privileged ? (u?.real_name ?? "") : present(u?.real_name)),
    email: pii(u?.email),
    birthday: privileged ? birthday : "",
    age: ageFrom(birthday),
    country,
    address: [pii(u?.address_line1), pii(u?.address_line2), pii(u?.address_city), pii(u?.address_state), pii(u?.address_postal), country]
      .filter(Boolean)
      .join(", "),
  });

  const repoUrl = isSafeUrl(p.repo_url) ? p.repo_url : null;
  const githubOwnerProfile = githubRepoOwnerProfile(repoUrl);
  const demoUrl = isSafeUrl(p.demo_url) ? p.demo_url : null;
  // Hardware reviews use stored Lapse links as build-process evidence.
  const track = (p.track ?? "Tools") as Track;
  const returnTo = `/review/${p.id}`;

  const claimCallout = (handle: string | null) => (
    <Callout tone="warning" icon="private">
      Heads up: <span className="break-all">{handle ?? claimedByOther ?? "another reviewer"}</span> is already reviewing this submission.
      Avoid double-grading it.
    </Callout>
  );

  // Repo, README and demo sit right under the
  // project description, so a reviewer reads what it is before opening it.
  const projectLinks = (
    <div className="flex flex-wrap items-center gap-2">
      {repoUrl ? (
        <>
          {/* data-review-link lets ReviewForm record that the repo/demo was
              opened (repo_opened/demo_opened on the review audit). */}
          <span data-review-link="repo" className="contents">
            <ButtonLink href={repoUrl} external variant="outline" icon="github">
              Repo
            </ButtonLink>
            {githubOwnerProfile && (
              <ButtonLink href={githubOwnerProfile} external variant="outline" icon="view">
                GitHub profile
              </ButtonLink>
            )}
            <ButtonLink href={`${repoUrl.replace(/\/$/, "")}#readme`} external variant="outline" icon="docs">
              README
            </ButtonLink>
          </span>
        </>
      ) : (
        <Badge tone="danger">No repo</Badge>
      )}
      {demoUrl ? (
        <span data-review-link="demo" className="contents">
          <ButtonLink href={demoUrl} external variant="outline" icon="link">
            Live demo
          </ButtonLink>
        </span>
      ) : null}
    </div>
  );

  // The builder line under the title: who built it, when and how long, all on one line.
  const ownerByline = (ownerName: string) => {
    const handle = p.users?.slack_id;
    return (
      <p className="rv-desk-byline">
        <span>
          by{" "}
          {access.isOwner ? (
            <TextLink href={`/players/${p.user_id}`} className="font-medium">
              {ownerName}
            </TextLink>
          ) : (
            <span className="font-medium">{ownerName}</span>
          )}
          {handle && handle !== ownerName && handle !== p.user_id && (
            <>
              {" "}
              <span className="hc-muted">
                <Mono>{handle}</Mono>
              </span>
            </>
          )}
          {acceptedCollaborators.length > 0 && <> with {collaboratorHours.map((c) => c.name).join(", ")}</>}
        </span>
        <span>Submitted {ago(p.shipped_at)}</span>
        <span>{hoursAndMinutes(loggedHours)} logged</span>
        <a href="#hackatime" className="hc-link">
          Hackatime: {hackatimeSummary}
          {hackatimeProjectNames.length > 0 && ` · ${hackatimeProjectNames.join(", ")}`}
        </a>
        <Mono>#{p.id}</Mono>
      </p>
    );
  };

  // The builder's details, the eligibility checklist and, for a team, each contributor's time. One section of the evidence list.
  const ownerDetails = (ownerName: string) => {
    const contributors = contributorsFor(ownerName);
    // A real team ship lists its people on the Team tab below.
    const team = acceptedCollaborators.length > 0 && summaryRows.length === 0;
    return (
      <Details
        open={team}
        summary={
          <>
            <Icon glyph="checkmark" size={18} className="hc-muted" />
            {team ? "Contributors, eligibility and builder details" : "Eligibility and builder details"}
          </>
        }
      >
        {team && summaryRows.length === 0 && (
          <div className="mb-4">
            <p className="hc-eyebrow mb-2">Time by contributor</p>
            <DescriptionList
              items={contributors.map((c) => [
                c.name,
                <Mono key={c.userId}>
                  Hackatime: {hackatimeTimeText(c.hackatime)} · {hoursAndMinutes(c.journalHours)} journals
                </Mono>,
              ])}
            />
            <p className="hc-caption mt-2 text-xs">
              Journal entries are labelled by who wrote them, and each commit in the Commits tab shows its own author.
            </p>
          </div>
        )}
          <ul className="hc-caption flex list-disc flex-col gap-1 pl-5 text-sm">
            <li>
              <strong>Not</strong> a school assignment, and <strong>not</strong> built as paid work. Both are
              ineligible.
            </li>
            <li>Repo has a usable README and the live demo actually works.</li>
            <li>The builder is aged 13 to 18.</li>
          </ul>
          <p className="hc-eyebrow mb-2 mt-4">
            {builderView.privileged ? "Builder details (name, email, age, shipping)" : "Builder details (age, fields on file)"}
          </p>
          <DescriptionList
            items={[
              ["Name", builderView.fullName],
              ["Email", builderView.email],
              ["Age", builderView.ageLabel],
              ["Country", builderView.country],
              ...(builderView.address !== null
                ? ([["Address", builderView.address]] as [ReactNode, ReactNode][])
                : []),
            ]}
          />
      </Details>
    );
  };

  // ---- Right column tabs.

  // The Flagship award (Pixl's Beacon) sits next to the verdict: reviewers decide it while grading.
  // toggleProjectPeak re-checks the reviewer role and own-project rule, on sample and real ships alike.
  const flagshipCard = !isOwn && access.isReviewer && !p.banned_at && p.status !== "draft" && (
    <Card
      padding="compact"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--surface-active)] text-[var(--text)]">
          <Icon glyph="rep" size={20} />
        </span>
        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <p className="hc-heading text-sm">Flagship <span className="hc-muted">opens Custom Orders</span></p>
            {p.is_peak ? <Badge tone="yellow">Active</Badge> : <Badge>Not nominated</Badge>}
          </div>
          <form action={toggleProjectPeak}>
            <input type="hidden" name="projectId" value={p.id} />
            {!p.is_peak && <input type="hidden" name="isPeak" value="1" />}
            <ActionButton
              size="sm"
              variant={p.is_peak ? "outline" : "cream"}
              icon={p.is_peak ? undefined : "rep"}
              pendingLabel={p.is_peak ? "Removing..." : "Marking..."}
            >
              {p.is_peak ? "Remove" : "Nominate"}
            </ActionButton>
          </form>
        </div>
      </div>
      <p className="hc-caption mt-2 text-xs">Puts the project at the top of Explore. It never changes Ore or Track XP.</p>
    </Card>
  );

  // What the first reviewer decided and wrote, for the final reviewer who may overturn it. It sits at the top of the Review tab, so the
  // final reviewer reads it before the form instead of flipping to Overview. The pipeline strip stays on Overview.
  const firstPassCard = isFinalStage && (
    <FirstPassCard
      verdict={p.first_pass_verdict ?? null}
      by={p.first_pass_by ?? null}
      at={p.first_pass_at ?? null}
      credited={p.first_pass_hours != null ? Number(p.first_pass_hours) : null}
      logged={loggedHours}
      journals={journals}
      totalReason={firstPassAudit?.["DEFLATION REASON"] || null}
      note={p.first_pass_note || null}
      isOwner={access.isOwner}
      isOwn={isOwn}
    />
  );

  // While the verdict form is open the first pass is folded to one line, so the form starts high enough for its verdict buttons to be
  // in view. A proposed ban or change request stays named on that line.
  const firstPassCredited = p.first_pass_hours != null ? Number(p.first_pass_hours) : null;
  const firstPassCutHours = firstPassCredited === null ? 0 : Math.max(0, Math.round((loggedHours - firstPassCredited) * 60) / 60);
  const firstPassProposal = p.first_pass_verdict === "banned" ? "ban" : p.first_pass_verdict === "needs_changes" ? "changes" : null;
  const firstPassBlock =
    firstPassCard && canReview && !claimedByOther ? (
      <div className="rv-first-pass">
        <Details
          summary={
            <span className="min-w-0 break-words">
              <strong>First pass:</strong>{" "}
              {firstPassProposal ? <span className="hc-problem">{firstPassProposal} proposed by </span> : "passed by "}
              {staffName(p.first_pass_by, "a reviewer")}
              {firstPassCredited !== null && ` · ${hoursAndMinutes(firstPassCredited)} of ${hoursAndMinutes(loggedHours)}`}
              {firstPassCutHours > 0 && ` · cut ${hoursAndMinutes(firstPassCutHours)}`}
            </span>
          }
        >
          {firstPassCard}
        </Details>
      </div>
    ) : (
      firstPassCard
    );

  const reviewTab = (
    <div className="flex flex-col gap-4 pt-4">
      {unscored && (
        <Callout tone="warning" icon="important">
          <strong>No fraud score was run on this ship.</strong> Telescreen did not check it, so your review is the only fraud check.
        </Callout>
      )}
      {firstPassBlock}
      {/* Read where the verdict is made, by the same people who may see the fraud score. */}
      {isReal && isFinalStage && (canViewAiTime || access.canFraudReview) && (
        <Suspense fallback={null}>
          <FraudNote projectId={p.id} />
        </Suspense>
      )}
      {canReview ? (
        <>
          <Card>
            <h3 className="hc-heading mb-2 text-base">
              {isProposedBan ? "Final pass" : secondPassStage ? "Spot check" : "First pass"}
            </h3>
            {!claimedByOther ? (
              <ReviewForm
              claimed={hasActiveClaim}
              projectId={p.id}
              repoUrl={p.repo_url}
              demoUrl={p.demo_url}
              claimedHours={payoutHours}
              claimedMinutes={realClaim?.minutes}
              // A first pass nobody has started opens at the suggestion; a later pass keeps what the earlier one decided.
              defaultHours={suggestion && !finalStageVerdict ? suggestion.hours : formDefaultHours}
              aiSuggestion={suggestion ?? undefined}
              overlap={overlap ?? undefined}
              findings={findings}
              aiStart={finalStageVerdict ? (p.first_pass_ai_hours != null ? round1(Number(p.first_pass_ai_hours)) : undefined) : suggestion?.aiHours}
              aiCheck={isOwn || !aiTimeCheck ? undefined : (suggestion?.aiHours ?? (Number(splitDetail?.aiSeconds) === 0 && Number(splitDetail?.humanSeconds) > 0 ? 0 : undefined))}
              aiMax={payoutHours - (Number(p.prior_approved_hours) || 0)}
              journalDeflatedHours={journalDeflatedHours}
              isSuper={access.isOwner}
              canEditSubmission={access.canEditSubmission}
              canEditFields={!isReal || (access.canEditSubmission && !isOwn)}
              secondPass={finalStageVerdict}
              proposedBan={isProposedBan}
              track={track}
              kind={p.kind === "hardware" ? "hardware" : "software"}
              ageFlag={ageFlag}
              team={teamHours}
              priorHours={Number(p.prior_approved_hours) || 0}
              reviewFields={reviewFields}
              firstAnswers={firstAnswers}
              currentName={p.name}
              currentDescription={p.description}
              currentImageUrl={p.image_url}
              defaultRevealName={staffSettings.reviewRevealName}
              defaultNotifyOnResubmit={staffSettings.reviewNotifyOnResubmit}
              initialReviewMacros={staffSettings.reviewMacros}
              teamMacros={await listTeamMacros()}
              initialMacroPromptDismissed={staffSettings.reviewMacroPromptDismissed}
              firstPass={
                firstPassAudit
                  ? {
                      technicalFeatures: firstPassAudit["TECHNICAL FEATURES"],
                      deflationReason: firstPassAudit["DEFLATION REASON"],
                      ageJustification: firstPassAudit["AGE JUSTIFICATION"],
                      notes: firstPassAudit["NOTES"],
                      note: p.first_pass_note,
                    }
                  : undefined
              }
              serverDraft={
                realDraft ?? (p.review_draft ? { draft: p.review_draft, by: p.review_draft_by, at: p.review_draft_at } : undefined)
              }
              />
            ) : (
              <div className="flex flex-col items-start gap-3 rounded-lg border border-[var(--border)] bg-[var(--sunken)] p-4">
                <p className="font-bold text-sm">Preview mode</p>
                <p className="hc-caption text-sm">
                  You can inspect the project and its evidence. The form opens here when they finish or their claim expires
                  (it lasts 30 minutes without activity).
                </p>
                <form action={beginReviewClaim}>
                  <input type="hidden" name="projectId" value={p.id} />
                  <ActionButton icon="view" pendingLabel="Claiming...">Try to claim</ActionButton>
                </form>
              </div>
            )}
          </Card>
        </>
      ) : (
        <ReviewClosed
          projectId={p.id}
          status={p.status}
          shelved={shelved}
          banned={p.banned_at ? { by: p.ban_by ?? null, at: p.banned_at, reason: p.ban_reason ?? null } : null}
          held={isHeld ? { by: p.hold_by ?? null } : null}
          isOwn={isOwn}
          isReviewer={access.isReviewer}
          isFinalStage={isFinalStage}
          ownProposal={ownProposal}
          ownPass={ownPass}
          noScoreComing={noScoreComing && p.kind !== "hardware"}
          continueForm={canSkipScore ? (
            <form action={continueWithoutFraudScore} className="mt-3">
              <input type="hidden" name="projectId" value={p.id} />
              <ActionButton
                variant="cream"
                size="sm"
                pendingLabel="Moving..."
                confirm="No fraud score was run on this ship. Move it to Spot check without one? The audit record will say so."
              >
                Continue without a fraud score
              </ActionButton>
            </form>
          ) : null}
        />
      )}
      {flagshipCard}
    </div>
  );

  const showHold = mayShowHold(access, { ...gateShip, isProjectOwner });
  const canShare = share !== null && (share.token !== null || (access.isOwner && share.canCreate));
  // The ban button is in the verdict form, which someone previewing another reviewer's ship does not get.
  const banOnReviewTab = canReview && canBan && !claimedByOther;
  const noActions = !showHold && !ownerSkipsScore && !canSendBack && !unshipNote && firstPassPay === null && !canExtend && !banOnReviewTab && !canShare;
  const actionsTab = (
    <div className="flex flex-col gap-4 pt-4">
      {showHold && (
        <Details summary="Put this review on hold">
          <form action={holdReview} className="flex flex-col gap-3">
            <input type="hidden" name="projectId" value={p.id} />
            <input type="hidden" name="returnTo" value={returnTo} />
            <p className="hc-caption text-sm">Blocks any verdict until released; the ship stays in the queue.</p>
            <Textarea aria-label="Why hold this" name="reason" required rows={2} placeholder="Why hold this (internal, not shown to the builder)..." />
            <ActionButton
              variant="outline"
              pendingLabel="Holding..."
              confirm="Hold this review? Nobody can submit a verdict on it until you or another owner releases it."
            >
              Hold this review
            </ActionButton>
          </form>
        </Details>
      )}

      {ownerSkipsScore && (
        <Details summary="Move to Spot check without a fraud score">
          <form action={continueWithoutFraudScore} className="flex flex-col gap-3">
            <input type="hidden" name="projectId" value={p.id} />
            <p className="hc-caption text-sm">Skips the fraud score, and the Ore stays pending. The audit record says no score was run.</p>
            <Textarea aria-label="Why skip the fraud score" name="reason" required rows={2} placeholder="Why move this on without a score (internal)..." />
            <ActionButton variant="cream" pendingLabel="Moving..." confirm="Move this ship to Spot check without a fraud score?">
              Move to Spot check
            </ActionButton>
          </form>
        </Details>
      )}

      {canSendBack && (
        <Details summary="Send back to first pass">
          <form action={sendBackToFirstPass} className="flex flex-col gap-3">
            <input type="hidden" name="projectId" value={p.id} />
            <p className="hc-caption text-sm">Gives no verdict and releases the Ore the first pass left pending.</p>
            {isReal && p.first_pass_by && (
              <label className="hc-check">
                <input type="checkbox" name="voidPayout" />
                <span>Also remove the first-pass reviewer&apos;s pay</span>
              </label>
            )}
            <Textarea
              aria-label="Why send this back"
              name="reason"
              required
              rows={2}
              placeholder="Why send this back (internal, not shown to the builder)..."
            />
            <ActionButton variant="cream" pendingLabel="Sending back..." confirm="Send this back to first pass?">
              Send back to first pass
            </ActionButton>
          </form>
        </Details>
      )}

      {unshipNote && (
        <Details summary="Unship to draft">
          <form action={unshipProject} className="flex flex-col gap-3">
            <input type="hidden" name="projectId" value={p.id} />
            <Callout tone="warning" icon="important">
              {unshipNote}
            </Callout>
            {isReal && p.first_pass_by && (
              <label className="hc-check">
                <input type="checkbox" name="voidPayout" />
                <span>Also remove the first-pass reviewer&apos;s pay</span>
              </label>
            )}
            <Textarea aria-label="Why unship this" name="reason" required rows={2} placeholder={isReal ? "Why unship this (the builder sees it)..." : "Why unship this..."} />
            <ActionButton
              variant="danger"
              pendingLabel="Unshipping..."
              confirm={`${unshipNote}\n\nUnship this project back to a draft? It leaves the queue.`}
            >
              Unship to draft
            </ActionButton>
          </form>
        </Details>
      )}

      {firstPassPay !== null && (
        <Details summary="Remove first-pass pay">
          <form action={removeReviewerPay} className="flex flex-col gap-3">
            <input type="hidden" name="projectId" value={p.id} />
            <p className="hc-caption text-sm">Removes the pending {firstPassPay} Ore of reviewer pay; the ship stays where it is.</p>
            <Textarea aria-label="Why remove this pay" name="reason" required rows={2} placeholder="Why remove this pay (kept in the audit log)..." />
            <ActionButton variant="outline" pendingLabel="Removing..." confirm="Remove the first-pass reviewer's pay for this ship?">
              Remove first-pass pay
            </ActionButton>
          </form>
        </Details>
      )}

      {share && canShare && <JournalShareLink seq={p.id} projectId={share.projectId} token={share.token} isOwner={access.isOwner} />}

      {canExtend && (
        <Details summary="Extend the submission deadline">
          <form action={extendDeadline} className="flex flex-col gap-3">
            <input type="hidden" name="projectId" value={p.id} />
            <p className="hc-caption text-sm">
              Gives 24 more hours from now to ship, and tells the builder and teammates.
              {deskShip?.deadlineExtendedUntil && deskShip.deadlineExtendedUntil.getTime() > Date.now()
                ? ` Already extended until ${utcLabel(deskShip.deadlineExtendedUntil)}.`
                : ""}
            </p>
            <Textarea aria-label="Why extend this" name="reason" required rows={2} placeholder="Why extend this (kept in the audit log)..." />
            <ActionButton variant="outline" pendingLabel="Extending..." confirm="Give this project 24 more hours?">
              Extend by 24 hours
            </ActionButton>
          </form>
        </Details>
      )}

      {banOnReviewTab && (
        <p className="hc-caption mt-3 text-sm">
          To ban or propose a ban, use the ban button on the Review tab.
        </p>
      )}
      {noActions && <p className="hc-caption text-sm">No actions are open to you on this ship.</p>}
    </div>
  );

  const overviewTab = (
    <div className="flex flex-col gap-4 pt-4">
      <Card>
        <p className="hc-eyebrow">Logged hours</p>
        <p className="mt-1 mb-3">
          <span className="hc-stat-value">{hoursAndMinutes(loggedHours)}</span>
        </p>
        <div className="flex h-2 gap-0.5 rounded-full bg-[var(--sunken)] shadow-[inset_0_0_0_1px_var(--border)]">
          {split.counted
            .filter((row) => row.hours > 0)
            .map((row) => (
              <div
                key={row.key}
                className="h-full basis-0 rounded-full"
                style={{ flexGrow: row.hours, ...HOURS_FILL[row.key] }}
                title={`${row.label}: ${hoursAndMinutes(row.hours)}`}
              />
            ))}
        </div>
        <div className="mt-4 flex flex-col gap-2 text-sm">
          {split.counted.map((row) => {
            const content = (
              <>
                <span className="inline-block size-2.5 shrink-0 rounded-[3px]" style={HOURS_FILL[row.key]} aria-hidden="true" />
                {row.label}
                <span className="hc-mono ml-auto">{hoursAndMinutes(row.hours)}</span>
              </>
            );
            return row.label === "Hackatime" ? (
              <a key={row.key} href="#hackatime" className="hc-link flex items-center gap-2" title="See Hackatime evidence">
                {content}
              </a>
            ) : (
              <div key={row.key} className="flex items-center gap-2">
                {content}
              </div>
            );
          })}
        </div>
        {split.evidence && (
          <div className="mt-3 border-t border-[var(--border)] pt-3 text-sm">
            <a href="#hackatime" className="hc-link flex items-center gap-2" title="See Hackatime evidence">
              Hackatime evidence
              <span className="ml-auto">
                <span className={split.evidence.hours === null ? undefined : "hc-mono"}>{hackatimeSummary}</span>
              </span>
            </a>
            <p className="hc-caption mt-1 text-xs">All time in the linked projects. Only time not counted before is added above.</p>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader title="Pipeline" icon="list-checked" />
        <div className="flex flex-col gap-4">
          <ReviewPipelineSteps
            shippedAt={p.shipped_at}
            firstPassAt={p.first_pass_at}
            status={p.status}
          />
          {isFinalStage && canSecondPass && (!isReal || !isOwn) && (
            <SecondPassChecklist
              projectId={p.id}
              values={{
                second_pass_telescreen_checked: Boolean(p.second_pass_telescreen_checked),
                second_pass_hours_deflated: Boolean(p.second_pass_hours_deflated),
                second_pass_heartbeats_added: Boolean(p.second_pass_heartbeats_added),
              }}
            />
          )}
        </div>
      </Card>
    </div>
  );

  const rightTabs = [
    { key: "review", label: "Review", content: reviewTab },
    { key: "actions", label: "Actions", content: actionsTab },
    { key: "overview", label: "Overview", content: overviewTab },
    {
      key: "notes",
      label: (
        <>
          Notes {notes.length > 0 && <CountBadge>{notes.length}</CountBadge>}
        </>
      ),
      content: (
        <div className="pt-4">
          {isOwn ? (
            <EmptyState title="Your own project" icon="private">
              Reviewers&apos; notes on your own project are hidden.
            </EmptyState>
          ) : (
            <ProjectNotes projectId={p.id} notes={notes} viewerId={access.session.personId} />
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="hc-review rv-page-full rv-desk flex flex-col gap-6" data-lenis-prevent>
      {hasActiveClaim && canReview && <ReviewHeartbeat projectId={projectId} />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <QueueBackLink />
        <div className="flex flex-wrap items-center gap-3">
          {/* Where the columns stack, the verdict sits below all the evidence. */}
          {canReview && !claimedByOther && (
            <a href="#verdict" className={`${buttonClass("outline", "sm")} lg:hidden`}>
              Jump to verdict
            </a>
          )}
          <ButtonLink href={`/projects/${p.id}`} variant="outline" size="sm">
            Open in project view
          </ButtonLink>
        </div>
      </div>

      {(error || ok || claimedByOther) && (
        <div className="flex flex-col gap-3">
          <Flash error={error} ok={ok} />
          {claimedByOther &&
            (claimHandlePromise ? (
              <Suspense fallback={claimCallout(null)}>
                <Await promise={claimHandlePromise}>{(handle) => claimCallout(handle)}</Await>
              </Suspense>
            ) : (
              claimCallout(null)
            ))}
        </div>
      )}

      <ReviewSplit initialWidth={staffSettings.reviewPanelWidth}>
        <div className="rv-desk-main flex min-w-0 flex-col gap-6" role="region" aria-label="Project and evidence" tabIndex={0}>
          <header className="rv-desk-head">
            <h1 className="hc-title break-words">{p.name}</h1>
            <div className="rv-desk-meta">
              <StatusBadge status={p.status} />
              <span title="One track per project. It locks when the builder submits.">
                <TrackBadge track={track} />
              </span>
              <TypeBadge type={p.project_type} />
              {/* The Update card below says it is an update ship, so the header leaves the Update badge out. */}
              <ShipBadges project={p} showUpdate={false} />
              {p.is_peak && <Badge tone="yellow" icon="rep">Flagship</Badge>}
              {isHeld && (
                <Badge tone="warning" icon="private">
                  On hold
                </Badge>
              )}
              <Suspense fallback={ownerByline(ownerNameFor(null))}>
                <Await promise={ownerHandlePromise}>{(handle) => ownerByline(ownerNameFor(handle))}</Await>
              </Suspense>
            </div>
          </header>

          {/* The evidence: one sheet, each part a section with a rule between, the long ones open and close. */}
          <section className="rv-desk-sheet" aria-label="Submission">
          {isAllowedImageSrc(p.image_url) && (
            <img
              src={p.image_url}
              alt=""
              referrerPolicy="no-referrer"
              className="rv-desk-image"
            />
          )}

          <div className="rv-desk-intro">
            {p.description ? (
              <ClampText label="description">
                <div className="hc-markdown" dangerouslySetInnerHTML={{ __html: renderMarkdown(p.description) }} />
              </ClampText>
            ) : (
              <Muted className="text-sm">No description.</Muted>
            )}
            <div className="rv-desk-links">{projectLinks}</div>
          </div>

          <Suspense fallback={null}>
            <Await promise={dipPromise}>{(dip) => <DoubleDipBanner systemNote={dip ? (dip.status === "flagged" && !dip.earlier ? dip.systemNote : "") : p.system_note} />}</Await>
          </Suspense>
          {/* A real ship's pre-check is a stored check row; a sample ship carries it on the project. */}
          <PrecheckCallout
            view={precheckView(
              !isReal
                ? p
                : precheckRow && !isOwn
                  ? { ai_review_status: precheckRow.status === "cleared" ? "clear" : precheckRow.status, ai_review_summary: precheckRow.summary, ai_review_findings: precheckRow.detail, ai_review_error: "" }
                  : {},
            )}
          />

          {!p.used_ai && (
            <Suspense fallback={null}>
              <Await promise={commitsPromise}>
                {(commits) => {
                  const aiCommits = commits.commits.filter((c) => c.ai && !c.afterSubmit).length;
                  if (aiCommits === 0) return null;
                  return (
                    <Callout tone="danger" icon="important">
                      {aiCommits} commit{aiCommits === 1 ? "" : "s"} in this repo {aiCommits === 1 ? "is" : "are"}{" "}
                      signed by an AI tool, but the builder did not tick &ldquo;AI used&rdquo;. Undisclosed AI: verify
                      before crediting.
                    </Callout>
                  );
                }}
              </Await>
            </Suspense>
          )}
          {(p.is_update || Number(p.prior_approved_hours) > 0) && (
            <NoteCallout tone="info" icon="view-reload" title="Update ship">
              {Number(p.prior_approved_hours) > 0 && (
                <p>
                  {round1(Number(p.prior_approved_hours))}h were approved {sinceDate ? `on ${sinceDate}` : "before"} and are not paid again. Commits,
                  Hackatime and the AI check below are read from then on.
                </p>
              )}
              <p className={Number(p.prior_approved_hours) > 0 ? "mt-2" : undefined}>
                <strong>What changed: </strong>
                {p.update_notes?.trim() || "The builder wrote no change note."}
              </p>
            </NoteCallout>
          )}
          {p.other_ysws_notes && (
            <NoteCallout tone="warning" icon="important" title="What changed since their other YSWS submission">
              {p.other_ysws_notes}
            </NoteCallout>
          )}
          {(p.ship_note || p.used_ai) && (
            <div className="rv-desk-notes">
              {p.ship_note && (
                <div>
                  <h2 className="hc-eyebrow">Note from the builder</h2>
                  <ClampText label="builder's note">
                    <p className="whitespace-pre-wrap text-sm">{p.ship_note}</p>
                  </ClampText>
                </div>
              )}
              {p.used_ai && (
                <div>
                  <h2 className="hc-eyebrow">AI declaration</h2>
                  <ClampText label="AI declaration">
                    <p className="whitespace-pre-wrap text-sm">{p.ai_notes || "The builder ticked “AI used” but gave no details."}</p>
                  </ClampText>
                </div>
              )}
            </div>
          )}

          {/* Two folded sections share a row; an open one takes the full width. */}
          <div className="rv-desk-folds">
          <Suspense fallback={ownerDetails(ownerNameFor(null))}>
            <Await promise={ownerHandlePromise}>{(handle) => ownerDetails(ownerNameFor(handle))}</Await>
          </Suspense>

          {/* What LOADOUT adds to the ship page, folded away. The count keeps a warning inside from going unseen. */}
          <details className="hc-details rv-checks">
            <summary>
              <Icon glyph="list-checked" size={18} className="hc-muted" />
              LOADOUT checks
              <Suspense fallback={null}>
                <ChecksToLookAt projectId={p.id} showScores={canViewAiTime || access.canFraudReview} />
              </Suspense>
            </summary>
            <div className="hc-details-body">
              {isReal ? <ProjectRecordSummary project={p} showFitGateOutcome={false} /> : null}
              {isReal ? <FitGatePanel shipId={p.id} currentOutcome={p.fit_gate_outcome ?? null} canDecide={access.isReviewer && p.status === "shipped" && !ownBlocked && !isHeld && !shelved} /> : null}
              {isReal && access.isReviewer && !ownBlocked && RERUN_STAGES.includes(p.status) && (
                <form action={rerunShipEvidence} className="flex flex-wrap items-center gap-3">
                  <input type="hidden" name="projectId" value={p.id} />
                  <ActionButton variant="outline" size="sm" icon="view-reload" pendingLabel="Reading again...">
                    Re-run the evidence
                  </ActionButton>
                  <Muted className="text-sm">Reads the repo, Hackatime and the automated checks again. Once every 10 minutes.</Muted>
                </form>
              )}
              {/* The automated checks LOADOUT runs itself (lib/platform/fraud): pre-check, double dip, Telescreen and Fraudy. Read-only. */}
              <Suspense fallback={null}>
                <FraudChecksPanel projectId={p.id} showScores={canViewAiTime || access.canFraudReview} canDismiss={access.isReviewer && !isOwn} />
              </Suspense>
            </div>
          </details>
          </div>

          {p.kind === "hardware" && (
            <Card>
              <CardHeader title="Bill of materials" icon="bank-account" />
              <div className="flex flex-col gap-2">
                <p className="hc-caption text-sm">
                  Read the parts against the Lapse recordings. Every part needs a quantity and a source.
                </p>
                {p.bom_url && bomPromise ? (
                  <>
                    <Suspense fallback={<Muted className="text-sm"><span role="status">Loading BOM preview...</span></Muted>}>
                      <Await promise={bomPromise}>
                        {(bomRows) =>
                          bomRows ? (
                            <Details
                              open
                              summary={`View BOM (${bomRows.length - 1} item${bomRows.length - 1 === 1 ? "" : "s"})`}
                            >
                              <Table headers={bomRows[0]}>
                                {bomRows.slice(1).map((row, i) => (
                                  <tr key={i}>
                                    {row.map((cell, j) => (
                                      <td key={j} className="whitespace-nowrap">
                                        {cell}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </Table>
                            </Details>
                          ) : (
                            <Muted className="text-sm">Couldn&apos;t load a preview, download it instead.</Muted>
                          )
                        }
                      </Await>
                    </Suspense>
                    <TextLink href={p.bom_url} external className="text-sm">
                      Download BOM (.csv)
                    </TextLink>
                  </>
                ) : (
                  <Muted className="text-sm">Not uploaded.</Muted>
                )}
              </div>
            </Card>
          )}

          </section>

          <Suspense fallback={<CardSkeleton lines={6} />}>
            <Await
              promise={Promise.all([commitsPromise, yswsPromise, ownerHandlePromise, lapsesPromise, isReal ? journalPhotos(p.id) : Promise.resolve({}), dipPromise])}
            >
              {([commits, yswsArchive, ownerHandle, lapses, photos, dip]) => (
                <ReviewDetailTabs
                  projectId={p.id}
                  aiSplit={aiSplit}
                  commits={commits}
                  since={approvedOn ?? undefined}
                  journals={journals}
                  team={summaryRows.length > 0 ? { ownerId: p.user_id, rows: summaryRows } : undefined}
                  journalPhotos={photos}
                  dipCheck={dip}
                  demoUrl={p.demo_url ?? null}
                  contributorNames={{
                    ...Object.fromEntries(contributorsFor(ownerNameFor(ownerHandle)).map((c) => [c.userId, c.name])),
                    ...Object.fromEntries(names),
                  }}
                  reviewAudits={reviewAudits}
                  yswsShips={yswsArchive.ships}
                  yswsArchiveStatus={yswsArchive.status}
                  yswsImport={
                    p.imported_from_ysws
                      ? {
                          ysws: String(p.imported_from_ysws),
                          hours: Number(p.imported_ysws_hours) || 0,
                          approvedAt: p.imported_ysws_approved_at ? String(p.imported_ysws_approved_at) : null,
                        }
                      : null
                  }
                  hackatimeReports={hackatimeReports}
                  hackatimeDetail={isReal ? reviewDetailState() : undefined}
                  lapses={lapses}
                  repoUrl={p.repo_url ?? null}
                  // The platform refuses an entry decision outside a ship this reviewer can judge now, so none is offered there.
                  journalDecisions={!isReal || (canReview && !isProposedBan && !claimedByOther)}
                  usedAi={!!p.used_ai}
                  aiNotes={p.ai_notes ?? null}
                  noAiDeclaration={isReal && !p.used_ai && !p.ai_use_categories?.includes("no-ai")}
                  canViewAiTime={canViewAiTime}
                />
              )}
            </Await>
          </Suspense>
        </div>

        <aside data-review-panel className="rv-desk-panel flex min-w-0 flex-col gap-4" aria-label="Review panel" tabIndex={0}>
          {/* Pinned above the tabs, never behind a click: the "stop and look
              at this before you decide" states. */}
          {isHeld && (
            <Callout tone="warning" icon="private">
              <p className="font-bold">On hold, can&apos;t be reviewed right now</p>
              <p className="mt-1">{p.hold_reason || "No reason given."}</p>
              <p className="hc-caption mt-1 text-xs">
                Held by {staffName(p.hold_by, "an owner")}
                {p.hold_at ? ` on ${formatDateTime(p.hold_at)}` : ""}.
              </p>
              {(access.isOwner || heldByMe) && (
                <form action={releaseReviewHold} className="mt-2">
                  <input type="hidden" name="projectId" value={p.id} />
                  <input type="hidden" name="returnTo" value={returnTo} />
                  <ActionButton
                    variant="outline"
                    size="sm"
                    pendingLabel="Releasing..."
                    confirm="Release the hold on this project? It goes back to normal review."
                  >
                    Release hold
                  </ActionButton>
                </form>
              )}
            </Callout>
          )}

          {erasure && <ErasureCallout notice={erasure} />}

          {ageFlag && (
            <Callout tone="warning" icon="important">
              <p className="font-bold">Age eligibility</p>
              <p className="mt-1">
                This builder turned 19 between shipping this project and now. LOADOUT is for ages 13 to 18, so write what
                you checked in the age justification before deciding, and leave any age exception to an owner.
              </p>
              {ageException && <p className="mt-1 font-bold">Exception on file: {ageException}</p>}
            </Callout>
          )}

          {p.final_resubmit && (
            <Callout tone="warning" icon="important">
              <p className="font-bold">Final resubmit</p>
              <p className="mt-1">
                This was shipped after the deadline. Approve it or ban it: if you ask for changes again, it can&apos;t be shipped
                again.
              </p>
            </Callout>
          )}

          {selfReviewing && (
            <Callout tone="warning" icon="private">
              <p className="font-bold">Self-review exception</p>
              <p className="mt-1">
                An owner lets you do the first pass on your own ship for now. It earns no reviewer pay, and someone else still gives
                the final verdict.
              </p>
            </Callout>
          )}

          <Tabs variant="segmented" sticky tabs={rightTabs} />
        </aside>
      </ReviewSplit>

      <nav aria-label="Previous and next ship" className="rv-page-footer flex flex-wrap items-center justify-between gap-x-4 gap-y-2 [&>:last-child]:ml-auto">
        <ReviewShortcuts />
        <Suspense fallback={<QueueNav prevId={null} nextHref={null} index={-1} total={0} />}>
          <Await promise={Promise.all([queuePromise, nextPromise])}>
            {([queue, nextHref]) => {
              const idx = queue.indexOf(projectId);
              return (
                <QueueNav
                  prevId={idx > 0 ? queue[idx - 1] : null}
                  nextHref={nextHref}
                  index={idx}
                  total={queue.length}
                />
              );
            }}
          </Await>
        </Suspense>
      </nav>
    </div>
  );
}

function QueueNav({
  prevId,
  nextHref,
  index,
  total,
}: {
  prevId: number | string | null;
  /** Where Next goes: the next ship to review, or the queue when there is none (the same rule as the redirect after a verdict). */
  nextHref: string | null;
  /** This submission's position in the queue, -1 when it isn't in it. */
  index: number;
  total: number;
}) {
  // The position goes on the Prev button ("Prev · 4/21") so it's readable at a glance. Next is not the next row of the list: it is
  // the next ship that still needs a verdict. The two buttons float over the page's bottom corners, with no bar behind them.
  const prev =
    prevId != null ? (
      <Link href={`/review/${prevId}`} prefetch={false} data-shortcut="prev" className={buttonClass("outline", "md")}>
        <Icon glyph="view-back" size={18} /> Prev{index >= 0 ? ` · ${index}/${total}` : ""}
      </Link>
    ) : (
      <span className={`${buttonClass("outline", "md")} pointer-events-none opacity-40`} aria-disabled>
        <Icon glyph="view-back" size={18} /> Prev
      </span>
    );
  const next =
    nextHref != null ? (
      <Link
        href={nextHref}
        prefetch={false}
        data-shortcut="next"
        title={!/^\/review\/\d+$/.test(nextHref) ? "No other ship is waiting. Back to the queue." : "The next ship that needs a verdict"}
        className={buttonClass("outline", "md")}
      >
        {!/^\/review\/\d+$/.test(nextHref) ? "Back to queue" : "Next to review"} <Icon glyph="view-forward" size={18} />
      </Link>
    ) : (
      <span className={`${buttonClass("outline", "md")} pointer-events-none opacity-40`} aria-disabled>
        Next to review <Icon glyph="view-forward" size={18} />
      </span>
    );
  return (
    <>
      {prev}
      {next}
    </>
  );
}

// What the server's AI pre-check found on the latest ship (apps/server/src/
// precheck/). Missing items are the clear-cut requirements; notes are the
// model's read and never decided anything on their own. Model text renders as
// plain text.
function PrecheckCallout({ view }: { view: PrecheckView | null }) {
  if (!view) return null;
  if (view.status === "pending")
    return (
      <Callout tone="neutral" icon="clock">
        AI pre-check is still running on this ship.
      </Callout>
    );
  if (view.status === "error")
    return (
      <Callout tone="neutral" icon="info">
        AI pre-check couldn&apos;t run on this ship{view.skipped ? `: ${view.skipped}` : "."}
      </Callout>
    );
  const missing = view.findings.length > 0;
  return (
    <Callout tone={missing ? "warning" : "info"} icon={missing ? "important" : "info"}>
      <div className="flex flex-col gap-2">
        <strong>
          {view.status === "sent_back"
            ? "AI pre-check sent this back to the maker"
            : missing
              ? "AI pre-check: required items look missing"
              : "AI pre-check: nothing required is missing"}
        </strong>
        {view.summary && <span>{view.summary}</span>}
        {missing && (
          <ul className="list-disc pl-5">
            {view.findings.map((f) => (
              <li key={f.id}>
                {f.label}
                {f.evidence && <span className="hc-caption"> ({f.evidence})</span>}
              </li>
            ))}
          </ul>
        )}
        {view.notes.length > 0 && (
          <div>
            <span className="hc-caption">Notes for you (never sent anything back):</span>
            <ul className="list-disc pl-5">
              {view.notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          </div>
        )}
        {view.skipped && <span className="hc-caption">Skipped: {view.skipped}</span>}
      </div>
    </Callout>
  );
}
