"use server";
// The reviewer site's server actions. Same exported names and call shapes as Pixl's app/actions.ts for what the review area
// calls. Each one checks the role and runs the same input rules Pixl runs (feedback required, hours a number, a reason when hours
// are lowered, the audit sections). A real ship (Project.seq 100000 and up) is then handed to lib/platform/review-actions.ts, which
// writes to the database (see "Real ships" below). A sample ship (a development fixture) is kept in the in-memory sample store
// (reviewer-dash/lib/sample/store.ts), which is empty again when the server restarts. No Slack, Airtable, Pixo or other service
// is called.
import { saveDraftForShip } from "@/lib/platform/review-draft";
import { loadDeskShip } from "@/lib/platform/review-data";
import { deadlineExtended, guidelinesSkipped, payoutRemoved } from "@/lib/platform/notices";
import { ownerEmails } from "@/lib/platform/session";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireGuidelinesAck, requirePage } from "../lib/guard";
import { MAX_CUSTOM_REVIEW_MACROS, parseCustomReviewMacros } from "../lib/reviewMacros";
import { ackGuidelines, firstPassAccess, getProject, listCollaboratorsForProject, nextReviewId, REVIEW_LOCK_MS, getStaffSettings, saveStaffSettingsRow } from "../lib/db";
import { activeReviewClaim } from "../lib/reviewClaimState";
import { buildAuditNote, TECHNICAL_FEATURES_MIN } from "../lib/auditNote";
import { GUIDELINES_SKIP_COOKIE, guidelinesSkipCookieOptions, guidelinesSkipValue, GUIDELINES_VERSION } from "../lib/guidelines";
import { audit } from "../lib/audit";
import { clampReviewPanelWidth } from "../lib/staffSettings";
import { baseProject, shipFor, staffLabel, JOURNALS } from "../lib/sample/index";
import { patchProject, store, nextSampleId } from "../lib/sample/store";
import { type AdminAccess } from "../lib/roles";
import { queueAllows } from "../lib/reviewAccess";
import { projectActionRefusal, sampleClaimRefusal, sendBackRefusal, unshipRefusal, type GateShip } from "../lib/reviewGates";
import { nextReviewArgs, nextReviewHref } from "../lib/reviewNext";
import { redirectTarget } from "../lib/redirectTarget";
import type { VerdictResult } from "../lib/verdictLeave";
import type { ProjectRow, ReviewAuditRow } from "../lib/db";
import { refererPath, withNotice } from "../lib/sample/referer";
import { sampleActionRefusal } from "../lib/sample/availability";
import { forgetRepo } from "../lib/commits";
import { safeRedirectPath } from "../lib/safeUrl";
import type { FormState } from "@/lib/platform/actions";
import {
  addReviewNote,
  editReviewNote,
  claimShip,
  decideJournal,
  heartbeat,
  placeHold,
  recordFitGateOutcome as recordFitGateOutcomeReal,
  releaseClaim,
  releaseHold,
  reviewVerdict,
  dismissEvidenceFlag,
  rerunEvidence,
  sendBackShip,
  skipFraudScore,
  unshipProject as unshipRealProject,
} from "@/lib/platform/review-actions";
import { isRealId, labelOf } from "../lib/real";
import { changeShareLink, type ShareChange } from "@/lib/platform/journal-share-data";
import { canReadReviewEvidence } from "../lib/reviewAccess";
import { db } from "@/lib/platform/db";
import { frozenAt } from "@/lib/platform/hackatime/freeze";
import { loadFileTime, loadInsights, loadSessions, type Detail, type Insights, type SessionCounts } from "@/lib/platform/hackatime/review-evidence";
import type { FileTimeReport } from "@/lib/platform/hackatime/file-time";
import { editSubmission, extendSubmission, grantSelfReview, removeShipPayout, revokeSelfReview, setFlagship, setSecondPassCheck } from "@/lib/platform/desk-extras";
import { canConfirmBan, canReleaseHold, placeHold as placeHoldRule, UPDATE_MIN_HOURS, updateMinimumMet } from "@/lib/platform/review-rules";

const back = (id: number): string => `/review/${id}`;
const bounce = (id: number, message: string): never => redirect(`${back(id)}?error=${encodeURIComponent(message)}`);

function current(id: number): ProjectRow | null {
  const base = baseProject(id);
  if (!base) return null;
  return { ...base, ...(store.overrides.get(id) ?? {}) };
}

// The label a sample move is recorded under. A real account is "Name (staff id)", as its real history reads; a sample account keeps
// the fixtures' own "handle (handle)", so its rows group with them.
const nameOf = ({ session }: AdminAccess): string =>
  session.slackId === session.personId ? labelOf(session.name, session.slackId) : staffLabel(session.slackId);

// ---- Real ships ----
// A ship with a real desk id (Project.seq, 100000 and up) is a database ship: the actions below hand the form to
// lib/platform/review-actions.ts, which checks the person, the stage and the rules again and writes in one transaction. A sample
// ship (a development fixture) keeps the in-memory path under each function.
const IDLE: FormState = { status: "idle" };
const NOT_FOR_REAL = "This isn't available for a real ship yet.";

// Forward the desk's form to a real action. An error bounces back to the ship's page with the message, as Pixl's actions do.
async function real(projectId: number, formData: FormData, action: (prev: FormState, fd: FormData) => Promise<FormState>): Promise<string> {
  const result = await action(IDLE, formData);
  if (result.status === "error") bounce(projectId, result.message);
  return result.status === "saved" ? result.message : "";
}

export async function recordFitGateOutcome(_previous: FormState, formData: FormData): Promise<FormState> {
  await requireReviewAction("reviewer");
  const projectId = Number(formData.get("ship") ?? 0);
  if (!isRealId(projectId)) return { status: "error", message: NOT_FOR_REAL };

  const fd = new FormData();
  fd.set("ship", String(projectId));
  fd.set("outcome", String(formData.get("outcome") ?? ""));
  const result = await recordFitGateOutcomeReal(IDLE, fd);
  revalidatePath("/", "layout");
  return result;
}

// Pixl's authorizeProjectAction, for every action that touches one project (R roles). The role gate of the action says who may
// try; this says whether they may do it to THIS ship, again on the server, whatever the page showed:
// - an owner set to not review (no_review) gives no verdicts and takes no claims;
// - a reviewer limited to one queue (reviewQueues) only touches ships of that kind;
// - nobody, owners included, acts on a ship they own or collaborate on (a pending invite counts), unless allowOwn.
// Whether the viewer owns the ship or collaborates on it (a pending invite counts). Read from the same rows the page reads.
async function ownsOrCollaborates(access: AdminAccess, projectId: number): Promise<boolean> {
  const handle = access.session.slackId;
  const data = await getProject(projectId);
  const owns = !!data?.project.users?.slack_id && data.project.users.slack_id === handle;
  const collaborates = (await listCollaboratorsForProject(projectId)).some(
    (c) => (c.status === "accepted" || c.status === "pending") && !!c.users?.slack_id && c.users.slack_id === handle,
  );
  return owns || collaborates;
}

// The refusal of authorize() as a message instead of a redirect, for an action a client component calls and must read the answer of.
async function authorizeRefusal(
  access: AdminAccess,
  projectId: number,
  opts: { allowOwn?: boolean; ownMessage?: string; needsReviewer?: boolean } = {},
): Promise<{ project: ProjectRow | null; message: string | null }> {
  // A production preview shows sample ships and changes none. Every sample write to one ship asks here, or asks the same question.
  const unavailable = sampleActionRefusal();
  if (unavailable) return { project: null, message: unavailable };
  const project = current(projectId);
  if (!project) return { project: null, message: "Project not found." };
  const message = projectActionRefusal({
    isReviewer: access.isReviewer,
    queueAllowed: queueAllows(access.reviewQueues, project.kind),
    owns: opts.allowOwn ? false : await ownsOrCollaborates(access, projectId),
    allowOwn: opts.allowOwn,
    needsReviewer: opts.needsReviewer,
    ownMessage: opts.ownMessage,
  });
  return { project, message };
}

async function authorize(access: AdminAccess, projectId: number, opts: { allowOwn?: boolean; ownMessage?: string; needsReviewer?: boolean } = {}): Promise<ProjectRow> {
  const { project, message } = await authorizeRefusal(access, projectId, opts);
  if (message || !project) return bounce(projectId, message ?? "Project not found.");
  return project;
}

// What the page knows about a ship when it decides what to show: the same facts the shared gates in reviewGates.ts read. A real ship
// comes from the platform rows, a sample ship from the in-memory store.
async function gateShip(access: AdminAccess, projectId: number): Promise<GateShip | null> {
  const real = isRealId(projectId);
  const project = real ? ((await getProject(projectId))?.project ?? null) : current(projectId);
  if (!project) return null;
  return {
    status: project.status,
    isReal: real,
    isHeld: !!project.hold_at,
    isBanned: !!project.banned_at,
    isShelved: !!(project.archived_at || project.rejected_at),
    isOwn: await ownsOrCollaborates(access, projectId),
    isProposedBan: project.status === "second_review" && project.first_pass_verdict === "banned",
  };
}

// Every desk action re-checks the guidelines acknowledgement. A page check alone is not enough: a verdict form can be
// invoked without opening the page. The two acknowledgement actions below are the exception, or they could never be reached.
async function requireReviewAction(req: Parameters<typeof requirePage>[0] = "reviewer") {
  const access = await requirePage(req);
  await requireGuidelinesAck(access);
  return access;
}

// ---- Hackatime detail ----

// The project behind a real desk id, only for a reviewer who may read its evidence and only for someone who is on it.
async function hackatimeSubject(projectId: number, personId: string) {
  const access = await requireReviewAction("reviewer");
  if (!isRealId(projectId)) return null;
  const data = await getProject(projectId);
  if (!data || !canReadReviewEvidence(access, data.project)) return null;
  const project = await db().project.findUnique({
    where: { seq: projectId },
    select: { id: true, ownerId: true, createdAt: true, submittedAt: true, status: true, hoursFrozenAt: true, collaborators: { where: { status: "accepted" }, select: { personId: true } } },
  });
  if (!project || (project.ownerId !== personId && !project.collaborators.some((c) => c.personId === personId))) return null;
  return project;
}

export async function loadHackatimeInsights(projectId: number, personId: string): Promise<Detail<Insights>> {
  const project = await hackatimeSubject(projectId, String(personId));
  return project ? loadInsights(String(personId), project.id) : { ok: false, message: "Project not found." };
}

export async function loadHackatimeFileTime(projectId: number, personId: string): Promise<Detail<FileTimeReport>> {
  const project = await hackatimeSubject(projectId, String(personId));
  if (!project) return { ok: false, message: "Project not found." };
  return loadFileTime(String(personId), project.id, { from: project.createdAt, to: project.submittedAt ?? new Date(), until: frozenAt(project) ?? undefined });
}

export async function loadHackatimeSessions(projectId: number, personId: string): Promise<Detail<SessionCounts>> {
  const project = await hackatimeSubject(projectId, String(personId));
  if (!project) return { ok: false, message: "Project not found." };
  return loadSessions(String(personId), project.id, { from: project.createdAt, to: project.submittedAt ?? new Date(), until: frozenAt(project) ?? undefined });
}

// ---- Guidelines ----

export async function acknowledgeGuidelines(): Promise<void> {
  const access = await requirePage("reviewer");
  await ackGuidelines(access.session.slackId, GUIDELINES_VERSION);
  redirect("/review");
}

export async function skipGuidelines(): Promise<void> {
  const access = await requirePage("reviewer");
  // A skip is not an acknowledgement: record it, then hand out a short-lived pass that requireGuidelinesAck accepts until it expires.
  await audit({
    action: "review.guidelines.skipped",
    result: "ok",
    actorType: "staff",
    actorId: access.session.slackId,
    slackId: access.session.slackId,
    target: "review/guidelines",
    meta: { version: GUIDELINES_VERSION },
  });
  // Pixl DMs its owners about a skip, so it never goes unnoticed.
  await guidelinesSkipped({ personId: access.session.personId, displayName: access.session.name }, ownerEmails(), new Date());
  (await cookies()).set(GUIDELINES_SKIP_COOKIE, guidelinesSkipValue(), guidelinesSkipCookieOptions());
  redirect("/review");
}

// ---- Claims ----

export async function beginReviewClaim(formData: FormData): Promise<void> {
  const access = await requireReviewAction("reviewer");
  const id = Number(formData.get("projectId"));
  if (!Number.isSafeInteger(id) || id <= 0) return;
  if (isRealId(id)) {
    await real(id, formData, claimShip);
    redirect(back(id));
  }
  const project = await authorize(access, id);
  const refusal = sampleClaimRefusal({
    held: !!project.hold_at,
    banned: !!project.banned_at,
    holder: activeReviewClaim(project, Date.now(), REVIEW_LOCK_MS),
    me: access.session.slackId,
  });
  if (refusal) bounce(id, refusal);
  patchProject(id, { reviewing_by: access.session.slackId, reviewing_at: new Date().toISOString() });
  redirect(back(id));
}

// The claim a reviewer takes by editing the form (no button, no redirect). The same gates as beginReviewClaim, but the answer comes
// back as data so the form can say what went wrong without leaving the page: the role (a person set to not review, or a role that
// cannot review, is refused), the queue limit, a ship the viewer owns or collaborates on, a hold or ban, and a live claim of someone
// else. Taking a claim you already hold only refreshes it; a second reviewer cannot take it over while it is live.
export type ClaimResult = { ok: true } | { ok: false; message: string };

export async function claimForReview(projectId: number): Promise<ClaimResult> {
  const access = await requireReviewAction("reviewer");
  if (!Number.isSafeInteger(projectId) || projectId <= 0) return { ok: false, message: "Project not found." };
  if (isRealId(projectId)) {
    const fd = new FormData();
    fd.set("ship", String(projectId));
    const result = await claimShip(IDLE, fd);
    return result.status === "error" ? { ok: false, message: result.message } : { ok: true };
  }
  const { project, message } = await authorizeRefusal(access, projectId);
  if (message || !project) return { ok: false, message: message ?? "Project not found." };
  const refusal = sampleClaimRefusal({
    held: !!project.hold_at,
    banned: !!project.banned_at,
    holder: activeReviewClaim(project, Date.now(), REVIEW_LOCK_MS),
    me: access.session.slackId,
  });
  if (refusal) return { ok: false, message: refusal };
  patchProject(projectId, { reviewing_by: access.session.slackId, reviewing_at: new Date().toISOString() });
  return { ok: true };
}

// A decision on a real ship's journal entry needs the live claim (mayDecideJournal). The Journals tab sits beside the form, and
// editing it is an edit like any other, so it takes the claim the way the form does: through claimForReview, the same gates, and
// only when the viewer does not already hold it. If the claim is refused, the decision that follows refuses with its own message.
async function claimUnlessHeld(access: AdminAccess, projectId: number): Promise<void> {
  const project = (await getProject(projectId))?.project;
  if (project && activeReviewClaim(project, Date.now(), REVIEW_LOCK_MS) === access.session.slackId) return;
  await claimForReview(projectId);
}

export async function endReviewClaim(formData: FormData): Promise<void> {
  const access = await requireReviewAction("reviewer");
  const id = Number(formData.get("projectId"));
  if (!Number.isSafeInteger(id) || id <= 0) return;
  if (isRealId(id)) {
    await real(id, formData, releaseClaim);
    redirect("/review");
  }
  const project = sampleActionRefusal() ? null : current(id);
  if (project && project.reviewing_by === access.session.slackId) patchProject(id, { reviewing_by: "", reviewing_at: null });
  redirect("/review");
}

export async function heartbeatReview(projectId: number): Promise<void> {
  const access = await requireReviewAction("reviewer");
  if (isRealId(projectId)) {
    const fd = new FormData();
    fd.set("ship", String(projectId));
    await heartbeat(IDLE, fd);
    return;
  }
  const project = sampleActionRefusal() ? null : current(projectId);
  if (project && project.reviewing_by === access.session.slackId) patchProject(projectId, { reviewing_at: new Date().toISOString() });
}

export async function releaseReviewClaim(projectId: number): Promise<void> {
  const access = await requireReviewAction("reviewer");
  if (isRealId(projectId)) {
    const fd = new FormData();
    fd.set("ship", String(projectId));
    await releaseClaim(IDLE, fd);
    return;
  }
  const project = sampleActionRefusal() ? null : current(projectId);
  if (project && project.reviewing_by === access.session.slackId) patchProject(projectId, { reviewing_by: "", reviewing_at: null });
}

// ---- The verdict ----

// LOADOUT's rules for a sample verdict (lib/platform/review-rules.ts and review-decisions.ts mayGiveVerdict), the same ones a real
// ship follows: a held ship takes no verdict, the reviewer must hold the claim, the final pass is for an owner or a final reviewer,
// and only an owner confirms a ban there.
function sampleVerdictRefusal(access: AdminAccess, project: ProjectRow, verdict: string): string | null {
  if (project.hold_at) return "This ship is on hold. Release the hold before giving a verdict.";
  if (activeReviewClaim(project, Date.now(), REVIEW_LOCK_MS) !== access.session.slackId)
    return "Start reviewing first, or reclaim this project if your lock expired.";
  if (project.status !== "second_review") return null;
  if (!access.isOwner && !access.canSecondPass) return "Only an owner or a final reviewer gives the final verdict, in Spot check.";
  if (verdict !== "ban") return null;
  const confirmed = canConfirmBan({ confirmerIsOwner: access.isOwner });
  return confirmed.ok ? null : confirmed.message;
}

// An approval needs hours to credit, and an update to an approved project needs 5 new approved hours (updateMinimumMet).
function sampleApprovalRefusal(project: ProjectRow, creditedMinutes: number): string | null {
  if (creditedMinutes <= 0) return "There are no hours to approve. Ask for changes instead of approving.";
  const priorMinutes = Math.round((project.prior_approved_hours ?? 0) * 60);
  if (!project.is_update || priorMinutes <= 0) return null;
  const added = updateMinimumMet({ priorApprovedMinutes: priorMinutes, totalMinutes: creditedMinutes });
  if (added.met) return null;
  return `This is an update to an approved project, and it needs at least ${UPDATE_MIN_HOURS} new approved hours. These hours add ${added.newMinutes} new minutes. Choose "needs changes" instead of approving.`;
}

export async function reviewProject(formData: FormData): Promise<void> {
  const access = await requireReviewAction("reviewer");
  const by = nameOf(access);
  const projectId = Number(formData.get("projectId") ?? 0);
  const verdict = String(formData.get("verdict") ?? "");
  const note = String(formData.get("note") ?? "").trim().slice(0, 1000);
  if (!projectId || !["approved", "needs_changes", "ban"].includes(verdict)) return;
  if (isRealId(projectId)) return reviewReal(access, projectId, verdict, note, formData);
  const project = await authorize(access, projectId);
  const stage = project.status;
  if (stage === "shipped") {
    const gate = await firstPassAccess(projectId, access.session.slackId, access.canOpenFullQueue);
    if (!gate.ok) bounce(projectId, gate.message);
  }
  if (stage !== "shipped" && stage !== "second_review") bounce(projectId, "This project isn't awaiting review anymore.");
  if (project.banned_at) bounce(projectId, "This project is already banned.");
  const refusal = sampleVerdictRefusal(access, project, verdict);
  if (refusal) bounce(projectId, refusal);
  const proposedBan = stage === "second_review" && project.first_pass_verdict === "banned";
  if (!note) bounce(projectId, "Feedback is required for every verdict.");

  const claimedHours = (project.hackatime_seconds ?? 0) / 3600 || JOURNALS.filter((j) => j.project_id === projectId).reduce((s, j) => s + j.hours, 0);
  const hoursRaw = String(formData.get("approvedHours") ?? "").trim();
  let approvedHours: number | null = null;
  if (hoursRaw !== "") {
    const n = Number(hoursRaw);
    if (!Number.isFinite(n) || n < 0) bounce(projectId, "Credited hours must be a number of 0 or more.");
    approvedHours = Math.min(Math.round(n * 10) / 10, Math.round(claimedHours * 10) / 10);
  }
  // An approval of a ban proposal overturns it and sends the ship back to the second pass, so it credits nothing yet.
  if (verdict === "approved" && !proposedBan) {
    const hoursRefusal = sampleApprovalRefusal(project, Math.round((approvedHours ?? claimedHours) * 60));
    if (hoursRefusal) bounce(projectId, hoursRefusal);
  }
  const auditSectionsRequired = verdict === "approved";
  const technicalFeatures = String(formData.get("technicalFeatures") ?? "").trim();
  if (auditSectionsRequired && technicalFeatures.length < TECHNICAL_FEATURES_MIN)
    bounce(projectId, `Describe concrete technical features you checked (min ${TECHNICAL_FEATURES_MIN} characters).`);
  const deflated = verdict === "approved" && approvedHours != null && approvedHours < Math.round(claimedHours * 10) / 10;
  const deflationReason = String(formData.get("deflationReason") ?? "").trim();
  if (deflated && !deflationReason) bounce(projectId, "Explain why the credited hours were lowered.");
  const notes = String(formData.get("notes") ?? "").trim();
  if (auditSectionsRequired && !notes) bounce(projectId, "Additional notes are required.");
  const auditNote = buildAuditNote({
    "TECHNICAL FEATURES": technicalFeatures,
    "DEFLATION REASON": deflationReason,
    "AGE JUSTIFICATION": String(formData.get("ageJustification") ?? "").trim(),
    NOTES: notes,
  });

  // What the verdict does to the sample row. At first pass an approval parks the ship for a final reviewer (second pass),
  // changes reserve it for this reviewer for three days, and a ban is only a proposal. At the final stage the verdict is final;
  // an approval of a ban proposal overturns the proposal and sends the ship back to the second pass (review-decisions.ts reroute).
  const now = new Date().toISOString();
  const finalStage = stage === "second_review";
  let auditVerdict: ReviewAuditRow["verdict"];
  if (verdict === "approved" && proposedBan) {
    auditVerdict = "ban_overturned";
    patchProject(projectId, { first_pass_verdict: null, second_pass_verdict: "not_fraud", reviewing_by: "", reviewing_at: null });
  } else if (verdict === "approved") {
    auditVerdict = finalStage ? "approved" : "first_pass_approved";
    patchProject(
      projectId,
      finalStage
        ? { status: "approved", approved_hours: approvedHours, review_note: note, review_note_by: by, reviewing_by: "", reviewing_at: null }
        : { status: "second_review", second_pass_verdict: "not_fraud", first_pass_by: by, first_pass_at: now, first_pass_note: note, first_pass_hours: approvedHours, first_pass_verdict: "approved", reviewing_by: "", reviewing_at: null },
    );
  } else if (verdict === "needs_changes") {
    auditVerdict = "needs_changes";
    patchProject(projectId, { status: "needs_changes", review_note: note, review_note_by: by, assigned_reviewer_slack_id: access.session.slackId, assigned_at: now, reviewing_by: "", reviewing_at: null });
  } else if (finalStage) {
    // canConfirmBan above: only an owner gets here.
    auditVerdict = "banned";
    patchProject(projectId, { status: "banned", banned_at: now, ban_reason: note, ban_by: by, reviewing_by: "", reviewing_at: null });
  } else {
    auditVerdict = "first_pass_banned";
    patchProject(projectId, { status: "second_review", first_pass_verdict: "banned", first_pass_by: by, first_pass_at: now, first_pass_note: note, reviewing_by: "", reviewing_at: null });
  }
  store.audits.unshift({
    id: nextSampleId(),
    project_id: projectId,
    user_id: project.user_id,
    reviewer: by,
    verdict: auditVerdict,
    note,
    audit_note: auditNote,
    claimed_hours: claimedHours,
    approved_hours: approvedHours,
    repo_opened: formData.get("repoOpened") === "1",
    demo_opened: formData.get("demoOpened") === "1",
    repo_seconds: Number(formData.get("repoSeconds") ?? 0) || 0,
    demo_seconds: Number(formData.get("demoSeconds") ?? 0) || 0,
    total_seconds: Number(formData.get("totalSeconds") ?? 0) || 0,
    created_at: now,
    player_name: shipFor(projectId)?.builder ?? project.user_id,
    project_name: project.name,
  });

  // The same rule the Next button on the review page follows (reviewNext.ts).
  const from = finalStage ? "second_review" : "shipped";
  redirect(nextReviewHref(await nextReviewId(nextReviewArgs(access, by, projectId, from)), from, !!proposedBan));
}

// The same verdict as reviewProject, for one still inside its Undo window when the reviewer left the ship's screen. It answers
// instead of redirecting, so sending it does not pull them away from where they went. A verdict that sticks redirects to the next
// ship or the queue; a refusal redirects back with ?error=.
export async function sendVerdictOnLeave(formData: FormData): Promise<VerdictResult> {
  const notSent: VerdictResult = { ok: false, message: "The verdict did not go through. Open the ship to see where it stands." };
  try {
    await reviewProject(formData);
    return notSent;
  } catch (err) {
    const target = redirectTarget(err);
    if (target === null) throw err;
    const url = new URL(target, "http://desk.invalid");
    const message = url.searchParams.get("error");
    if (message) return { ok: false, message };
    if (url.pathname !== "/review" && !url.pathname.startsWith("/review/")) return notSent;
    revalidatePath("/", "layout");
    return { ok: true };
  }
}

// A real ship's verdict. The credited hours work as Pixl's do: the form's "Hours to credit" is one total for the ship, at most the
// claim (every journal entry in full unless the reviewer cut it in the Journals tab). The platform action checks it again. The audit
// sections are the same ones Pixl asks for, and they are saved with the verdict.
async function reviewReal(access: AdminAccess, projectId: number, verdict: string, note: string, formData: FormData): Promise<never> {
  // reviewProject already calls requireReviewAction. Check again here so this deciding path stays gated if it is ever called
  // directly: a verdict form posted without opening the page must not skip the guidelines acknowledgement.
  await requireGuidelinesAck(access);
  if (!note) bounce(projectId, "Feedback is required for every verdict.");
  const technicalFeatures = String(formData.get("technicalFeatures") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();
  if (verdict === "approved") {
    if (technicalFeatures.length < TECHNICAL_FEATURES_MIN) bounce(projectId, `Describe concrete technical features you checked (min ${TECHNICAL_FEATURES_MIN} characters).`);
    if (!notes) bounce(projectId, "Additional notes are required.");
  }
  const fd = new FormData();
  fd.set("ship", String(projectId));
  fd.set("verdict", verdict);
  fd.set("note", note);
  fd.set("reasonCode", String(formData.get("changeReason") ?? ""));
  fd.set("approvedHours", String(formData.get("approvedHours") ?? ""));
  fd.set("aiHours", String(formData.get("aiHours") ?? ""));
  fd.set(
    "auditNote",
    buildAuditNote({
      "TECHNICAL FEATURES": technicalFeatures,
      "DEFLATION REASON": String(formData.get("deflationReason") ?? "").trim(),
      "AGE JUSTIFICATION": String(formData.get("ageJustification") ?? "").trim(),
      NOTES: notes,
    }),
  );
  for (const key of ["revealName", "notifyOnResubmit", "repoOpened", "demoOpened", "repoSeconds", "demoSeconds", "totalSeconds"]) fd.set(key, String(formData.get(key) ?? ""));
  // Per-person hours and AI hours on a team ship (personHours:<person id>, personAi:<person id>); the platform checks each one.
  // The owners' review questions (field_<id>); the platform reads only the fields this ship is asked.
  for (const [key, value] of formData.entries()) if ((key.startsWith("personHours:") || key.startsWith("personAi:") || key.startsWith("field_")) && typeof value === "string") fd.set(key, value);
  // Read before the verdict moves it: a second-pass verdict is followed by the next second-pass ship.
  const before = await loadDeskShip({ seq: projectId });
  const from = before?.status === "second-pass" ? "second_review" : "shipped";
  await real(projectId, fd, reviewVerdict);
  redirect(nextReviewHref(await nextReviewId(nextReviewArgs(access, nameOf(access), projectId, from)), from, !!before?.proposedBanBy));
}

export async function applySubmissionEdits(formData: FormData): Promise<void> {
  const access = await requireReviewAction({ review: "edit_submission" });
  const projectId = Number(formData.get("projectId") ?? 0);
  if (!projectId) return;
  if (!access.canEditSubmission) bounce(projectId, "You can't edit this submission.");
  if (isRealId(projectId)) {
    const fd = new FormData();
    fd.set("ship", String(projectId));
    for (const key of ["editedName", "editedRepoUrl", "editedDemoUrl", "editedDescription"]) fd.set(key, String(formData.get(key) ?? ""));
    await real(projectId, fd, editSubmission);
    redirect(back(projectId));
  }
  await authorize(access, projectId);
  const text = (key: string) => String(formData.get(key) ?? "").trim();
  const patch: Partial<ProjectRow> = {};
  if (text("editedName")) patch.name = text("editedName").slice(0, 200);
  if (text("editedRepoUrl")) patch.repo_url = text("editedRepoUrl");
  if (text("editedDemoUrl")) patch.demo_url = text("editedDemoUrl");
  if (text("editedDescription")) patch.description = text("editedDescription").slice(0, 5000);
  patchProject(projectId, patch);
  redirect(back(projectId));
}

export async function saveReviewDraft(projectId: number, draft: Record<string, string | number>): Promise<void> {
  if (isRealId(projectId)) return saveDraftForShip(projectId, draft);
  const access = await requireReviewAction("reviewer");
  if (!Number.isSafeInteger(projectId) || projectId <= 0) return;
  // A real ship keeps no shared draft yet; the form keeps its own copy in the browser.
  if (isRealId(projectId) || sampleActionRefusal()) return;
  patchProject(projectId, { review_draft: draft, review_draft_by: nameOf(access), review_draft_at: new Date().toISOString() });
}

export async function dismissReviewerMacroPrompt(): Promise<{ ok: boolean }> {
  const access = await requireReviewAction("reviewer");
  const settings = await getStaffSettings(access.session.personId);
  return {
    ok: await saveStaffSettingsRow(access.session.personId, {
      ...settings,
      reviewMacroPromptDismissed: true,
    }),
  };
}

export async function saveReviewerMacros(input: unknown): Promise<{ ok: boolean }> {
  const access = await requireReviewAction("reviewer");
  if (!Array.isArray(input) || input.length > MAX_CUSTOM_REVIEW_MACROS) return { ok: false };
  const macros = parseCustomReviewMacros(input);
  if (macros.length !== input.length) return { ok: false };
  const settings = await getStaffSettings(access.session.personId);
  return {
    ok: await saveStaffSettingsRow(access.session.personId, {
      ...settings,
      reviewMacros: macros,
      reviewMacroPromptDismissed: settings.reviewMacroPromptDismissed || macros.length > 0,
    }),
  };
}

export async function saveReviewPanelWidth(width: number): Promise<{ ok: boolean }> {
  const access = await requireReviewAction("reviewer");
  const settings = await getStaffSettings(access.session.personId);
  return { ok: await saveStaffSettingsRow(access.session.personId, { ...settings, reviewPanelWidth: clampReviewPanelWidth(width) }) };
}

// ---- Journals and notes ----

// What a save made on the ship's page answers. It never redirects back to that page: a redirect remounts it, which drops the open
// tab and whatever was typed. The revalidation shows the saved value in place.
export type InPlaceResult = { error?: string };

const saved = (): InPlaceResult => {
  revalidatePath("/", "layout");
  return {};
};

export async function setJournalHours(formData: FormData): Promise<InPlaceResult> {
  const access = await requireReviewAction("reviewer");
  const journalId = Number(formData.get("journalId") ?? 0);
  const projectId = Number(formData.get("projectId") ?? 0);
  if (!journalId || !projectId) return { error: "That entry was not found." };
  if (isRealId(projectId)) {
    const fd = new FormData();
    fd.set("ship", String(projectId));
    fd.set("journalSeq", String(journalId));
    fd.set("hours", String(formData.get("hours") ?? ""));
    fd.set("reason", String(formData.get("deflationReason") ?? ""));
    await claimUnlessHeld(access, projectId);
    const result = await decideJournal(IDLE, fd);
    return result.status === "error" ? { error: result.message } : saved();
  }
  const { message } = await authorizeRefusal(access, projectId);
  if (message) return { error: message };
  const entry = JOURNALS.find((j) => j.id === journalId && j.project_id === projectId);
  if (!entry) return { error: "That entry was not found." };
  const hours = Number(formData.get("hours"));
  if (!Number.isFinite(hours) || hours < 0) return { error: "Hours must be a number of 0 or more." };
  const kept = Math.min(Math.round(hours * 100) / 100, entry.hours);
  const reason = String(formData.get("deflationReason") ?? "").trim();
  if (kept < entry.hours && !reason) return { error: "Explain why the hours were lowered." };
  const action = kept >= entry.hours ? "approve-all" : kept <= 0 ? "reject" : "partial";
  store.journalApprovals.set(journalId, { approved_hours: kept < entry.hours ? kept : null, deflation_reason: kept < entry.hours ? reason : null, review_action: action });
  return saved();
}

// "Re-run the evidence" on a real ship: the desk forgets its cached commits and README, and the platform reads Hackatime and runs the
// double-dip check and the pre-check again (lib/platform/review-actions.ts rerunEvidence, which checks the person and the stage).
export async function rerunShipEvidence(formData: FormData): Promise<void> {
  await requireReviewAction("reviewer");
  const projectId = Number(formData.get("projectId") ?? 0);
  if (!projectId) return;
  if (!isRealId(projectId)) bounce(projectId, "A sample ship's evidence is fixed, so there is nothing to read again.");
  const fd = new FormData();
  fd.set("ship", String(projectId));
  const message = await real(projectId, fd, rerunEvidence);
  forgetRepo((await getProject(projectId))?.project.repo_url ?? null);
  revalidatePath("/", "layout");
  redirect(withNotice(back(projectId), "ok", message || "Saved."));
}

// Dismiss one evidence flag on a real ship, with a reason (lib/platform/review-actions.ts dismissEvidenceFlag checks the rest).
export async function dismissShipFlag(formData: FormData): Promise<void> {
  await requireReviewAction("reviewer");
  const projectId = Number(formData.get("projectId") ?? 0);
  if (!projectId || !isRealId(projectId)) return;
  const fd = new FormData();
  fd.set("ship", String(projectId));
  fd.set("key", String(formData.get("key") ?? ""));
  fd.set("reason", String(formData.get("reason") ?? ""));
  await real(projectId, fd, dismissEvidenceFlag);
  revalidatePath("/", "layout");
}

export async function dismissFinding(projectId: number, key: string, reason: string): Promise<InPlaceResult> {
  await requireReviewAction("reviewer");
  if (!isRealId(projectId)) return { error: "Sample data. Nothing was saved." };
  const fd = new FormData();
  fd.set("ship", String(projectId));
  fd.set("key", key);
  fd.set("reason", reason);
  const result = await dismissEvidenceFlag(IDLE, fd);
  if (result.status === "error") return { error: result.message };
  revalidatePath("/", "layout");
  return saved();
}

export async function addProjectNote(formData: FormData): Promise<InPlaceResult> {
  const access = await requireReviewAction("reviewer");
  const projectId = Number(formData.get("projectId") ?? 0);
  const body = String(formData.get("body") ?? "").trim().slice(0, 2000);
  if (!projectId || !body) return { error: "Write the note first." };
  if (isRealId(projectId)) {
    const fd = new FormData();
    fd.set("ship", String(projectId));
    fd.set("body", body);
    const image = formData.get("image");
    if (image instanceof File && image.size > 0) fd.set("image", image);
    const result = await addReviewNote(IDLE, fd);
    return result.status === "error" ? { error: result.message } : saved();
  }
  const { message } = await authorizeRefusal(access, projectId);
  if (message) return { error: message };
  const id = nextSampleId();
  store.notes.unshift({ id, project_id: projectId, author: nameOf(access), body, image_url: null, created_at: new Date().toISOString(), author_id: access.session.personId, note_key: String(id) });
  return saved();
}

export async function editProjectNote(formData: FormData): Promise<InPlaceResult> {
  const access = await requireReviewAction("reviewer");
  const projectId = Number(formData.get("projectId") ?? 0);
  const noteKey = String(formData.get("note") ?? "");
  const body = String(formData.get("body") ?? "").trim().slice(0, 2000);
  if (!projectId || !noteKey || !body) return { error: "Write the note first." };
  if (isRealId(projectId)) {
    const fd = new FormData();
    fd.set("ship", String(projectId));
    fd.set("note", noteKey);
    fd.set("body", body);
    const result = await editReviewNote(IDLE, fd);
    return result.status === "error" ? { error: result.message } : saved();
  }
  const { message } = await authorizeRefusal(access, projectId);
  if (message) return { error: message };
  const note = store.notes.find((n) => n.note_key === noteKey && n.project_id === projectId && n.author_id === access.session.personId);
  if (!note) return { error: "You can only edit your own notes." };
  Object.assign(note, { body, edited_at: new Date().toISOString() });
  return saved();
}

export async function updateSecondPassChecklist(formData: FormData): Promise<void> {
  const access = await requireReviewAction("reviewer");
  const projectId = Number(formData.get("projectId") ?? 0);
  if (!access.canSecondPass) redirect(`/review?error=${encodeURIComponent("Only a final reviewer can update this.")}`);
  const field = String(formData.get("field") ?? "");
  const allowed = ["second_pass_telescreen_checked", "second_pass_hours_deflated", "second_pass_heartbeats_added"];
  if (!allowed.includes(field)) return;
  if (isRealId(projectId)) {
    const fd = new FormData();
    fd.set("ship", String(projectId));
    fd.set("field", ["time", "hours", "evidence"][allowed.indexOf(field)]);
    fd.set("checked", String(formData.get("checked") ?? ""));
    await real(projectId, fd, setSecondPassCheck);
    revalidatePath("/", "layout");
    return;
  }
  await authorize(access, projectId);
  patchProject(projectId, { [field]: formData.get("checked") === "true" } as Partial<ProjectRow>);
  revalidatePath("/", "layout");
}

// Takes back the pending first-pass reviewer pay on a real ship (desk-extras.ts checks the person and the stage).
export async function removeReviewerPay(formData: FormData): Promise<void> {
  await requireReviewAction("reviewer");
  const projectId = Number(formData.get("projectId") ?? 0);
  if (!projectId || !isRealId(projectId)) return;
  const fd = new FormData();
  fd.set("ship", String(projectId));
  fd.set("reason", String(formData.get("reason") ?? ""));
  const since = new Date();
  const message = await real(projectId, fd, removeShipPayout);
  await payoutRemoved({ seq: projectId }, since);
  redirect(withNotice(back(projectId), "ok", message || "Saved."));
}

// The public journal link of a real ship (lib/platform/journal-share-data.ts). It is made at final approval; only an owner makes one
// for an approved ship that has none, replaces it or takes it away.
export async function createJournalShareLink(formData: FormData): Promise<void> {
  await journalShareChange(await requireReviewAction("owner"), "create", formData);
}

export async function regenerateJournalShareLink(formData: FormData): Promise<void> {
  await journalShareChange(await requireReviewAction("owner"), "regenerate", formData);
}

export async function revokeJournalShareLink(formData: FormData): Promise<void> {
  await journalShareChange(await requireReviewAction("owner"), "revoke", formData);
}

const SHARE_DONE: Record<ShareChange, string> = {
  create: "Journal link created.",
  regenerate: "New journal link. The old one no longer works.",
  revoke: "Journal link revoked.",
};

async function journalShareChange(access: AdminAccess, change: ShareChange, formData: FormData): Promise<void> {
  const projectId = Number(formData.get("projectId") ?? 0);
  if (!projectId || !isRealId(projectId)) return;
  const data = await getProject(projectId);
  if (!data || !canReadReviewEvidence(access, data.project)) bounce(projectId, "Project not found.");
  const project = await db().project.findUnique({ where: { seq: projectId }, select: { id: true } });
  if (!project) bounce(projectId, "Project not found.");
  const changed = await changeShareLink(project!.id, change, access.session.personId);
  revalidatePath("/", "layout");
  const refused = change === "create" ? "A link needs an approved project with at least one journal entry, and only one is made." : "Nothing to change.";
  redirect(withNotice(back(projectId), changed ? "ok" : "error", changed ? SHARE_DONE[change] : refused));
}

// 24 more hours past the submission deadline for one project (owners only).
export async function extendDeadline(formData: FormData): Promise<void> {
  await requireReviewAction("owner");
  const projectId = Number(formData.get("projectId") ?? 0);
  if (!projectId || !isRealId(projectId)) return;
  const fd = new FormData();
  fd.set("ship", String(projectId));
  fd.set("reason", String(formData.get("reason") ?? ""));
  const message = await real(projectId, fd, extendSubmission);
  await deadlineExtended(projectId);
  redirect(withNotice(back(projectId), "ok", message || "Saved."));
}

// Self-review exceptions, on the Admins page (owners only; desk-extras.ts checks again and audits).
async function selfReviewChange(formData: FormData, action: (prev: FormState, fd: FormData) => Promise<FormState>): Promise<never> {
  await requirePage("owner");
  const result = await action(IDLE, formData);
  revalidatePath("/", "layout");
  redirect(withNotice("/admins?tab=self-review", result.status === "error" ? "error" : "ok", result.status === "idle" ? "Saved." : result.message));
}

export async function addSelfReviewException(formData: FormData): Promise<void> {
  await selfReviewChange(formData, grantSelfReview);
}

export async function endSelfReviewException(formData: FormData): Promise<void> {
  await selfReviewChange(formData, revokeSelfReview);
}

// ---- Holds, peaks, unship, ban ----

export async function holdReview(formData: FormData): Promise<void> {
  const access = await requireReviewAction("reviewer");
  const projectId = Number(formData.get("projectId") ?? 0);
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 500);
  if (!projectId) return;
  if (isRealId(projectId)) {
    await real(projectId, formData, placeHold);
    redirect(back(projectId));
  }
  // LOADOUT's hold rules (review-rules.ts canHold and placeHold, the same ones a real ship follows): any reviewer may hold a ship that
  // waits for review, the ship's own owner included but not a collaborator, with a reason. Another reviewer's hold is replaced only
  // by an owner.
  const project = await authorize(access, projectId, { allowOwn: true });
  const handle = access.session.slackId;
  const ownerHandle = (await getProject(projectId))?.project.users?.slack_id ?? "";
  if (handle !== ownerHandle && (await ownsOrCollaborates(access, projectId))) bounce(projectId, "You can't hold a project you collaborate on.");
  if (!["shipped", "second_review", "fraud_review"].includes(project.status)) bounce(projectId, "Only a ship waiting for review can be held.");
  const existing = project.hold_at ? { by: holdHandle(project.hold_by), reason: project.hold_reason ?? "", at: new Date(project.hold_at) } : null;
  const placed = placeHoldRule({ reason, by: handle, now: new Date(), existing, isOwner: access.isOwner });
  if (!placed.ok) bounce(projectId, placed.message.startsWith("Another") ? "Another reviewer already holds this review. Only they, or an owner, can change it." : placed.message);
  patchProject(projectId, { hold_at: new Date().toISOString(), hold_by: nameOf(access), hold_reason: reason, reviewing_by: "", reviewing_at: null });
  redirect(back(projectId));
}

// hold_by is stored as "Name (handle)" (staffLabel); the handle is what the hold rules compare.
function holdHandle(holdBy: string | null | undefined): string {
  return holdBy?.match(/\(([^)]+)\)\s*$/)?.[1] ?? holdBy ?? "";
}

export async function releaseReviewHold(formData: FormData): Promise<void> {
  const access = await requireReviewAction("reviewer");
  const projectId = Number(formData.get("projectId") ?? 0);
  if (!projectId) return;
  if (isRealId(projectId)) {
    await real(projectId, formData, releaseHold);
    redirect(back(projectId));
  }
  const project = await authorize(access, projectId, { needsReviewer: false, allowOwn: true });
  // Only the reviewer who set the hold, or an owner, releases it (review-rules.ts canReleaseHold).
  const hold = project.hold_at ? { by: holdHandle(project.hold_by), reason: project.hold_reason ?? "", at: new Date(project.hold_at) } : null;
  if (!hold) bounce(projectId, "Nothing is held.");
  if (!canReleaseHold({ hold, releaserId: access.session.slackId, isOwner: access.isOwner })) bounce(projectId, "Only the reviewer who held this, or an owner, can release it.");
  patchProject(projectId, { hold_at: null, hold_by: "", hold_reason: "" });
  redirect(back(projectId));
}

export async function toggleProjectPeak(formData: FormData): Promise<void> {
  const access = await requireReviewAction("reviewer");
  const projectId = Number(formData.get("projectId") ?? 0);
  if (!projectId) return;
  if (isRealId(projectId)) {
    const fd = new FormData();
    fd.set("ship", String(projectId));
    fd.set("flagship", String(formData.get("isPeak") ?? ""));
    await real(projectId, fd, setFlagship);
    redirect(await refererPath(back(projectId)));
  }
  await authorize(access, projectId, { ownMessage: "You can't mark a project you own or collaborate on." });
  patchProject(projectId, { is_peak: formData.get("isPeak") === "1" });
  redirect(await refererPath(back(projectId)));
}

export async function unshipProject(formData: FormData): Promise<void> {
  const access = await requireReviewAction("reviewer");
  const projectId = Number(formData.get("projectId") ?? 0);
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 1000);
  if (!projectId) return;
  // The same rules the page shows the form by (reviewGates.ts): an owner or final reviewer, a ship in a stage that can be unshipped,
  // not on hold, not the viewer's own, and an owner only for a real ship. A real ship is then checked once more by mayUnship.
  const ship = await gateShip(access, projectId);
  if (!ship) bounce(projectId, "Project not found.");
  const refusal = unshipRefusal(access, ship!);
  if (refusal) bounce(projectId, refusal);
  if (!reason) bounce(projectId, "Say why you are unshipping this.");
  if (isRealId(projectId)) {
    await real(projectId, formData, unshipRealProject);
    redirect("/review");
  }
  // A reviewer limited to one queue only touches ships of that kind.
  await authorize(access, projectId);
  patchProject(projectId, { status: "draft", reviewing_by: "", reviewing_at: null });
  redirect("/review");
}

// A history row for a sample ship's desk move that is not a verdict on the hours (a send back), in the shape the verdict writes.
function sampleAudit(project: ProjectRow, reviewer: string, verdict: ReviewAuditRow["verdict"], note: string): ReviewAuditRow {
  return {
    id: nextSampleId(), project_id: project.id, user_id: project.user_id, reviewer, verdict, note, audit_note: "",
    claimed_hours: 0, approved_hours: null, repo_opened: false, demo_opened: false, repo_seconds: 0, demo_seconds: 0, total_seconds: 0,
    created_at: new Date().toISOString(), player_name: shipFor(project.id)?.builder ?? project.user_id, project_name: project.name,
  };
}

// Real ships only: the sample desk has none waiting for a score. The platform action checks who may (maySkipFraudScore).
export async function moveToSpotCheck(formData: FormData): Promise<void> {
  const access = await requireReviewAction("reviewer");
  const projectId = Number(formData.get("projectId") ?? 0);
  if (!isRealId(projectId)) return;
  if (!(await gateShip(access, projectId))) bounce(projectId, "Project not found.");
  await real(projectId, formData, skipFraudScore);
  redirect("/review/spot-check");
}

export async function sendBackToFirstPass(formData: FormData): Promise<void> {
  const access = await requireReviewAction("reviewer");
  const projectId = Number(formData.get("projectId") ?? 0);
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 1000);
  if (!projectId) return;
  const ship = await gateShip(access, projectId);
  if (!ship) bounce(projectId, "Project not found.");
  const refusal = sendBackRefusal(access, ship!);
  if (refusal) bounce(projectId, refusal);
  if (!reason) bounce(projectId, "Say why you are sending this back.");
  if (isRealId(projectId)) {
    await real(projectId, formData, sendBackShip);
    redirect("/review");
  }
  const project = await authorize(access, projectId);
  patchProject(projectId, {
    status: "shipped", second_pass_verdict: null, first_pass_verdict: null, first_pass_by: "", first_pass_at: null, first_pass_note: "", first_pass_hours: null, reviewing_by: "", reviewing_at: null,
  });
  store.audits.unshift(sampleAudit(project, nameOf(access), "sent_back", reason));
  redirect("/review");
}

// A parked software ship moves to Spot check with no fraud score. Real ships only; the platform action checks the switch, the
// person and the ship again.
export async function continueWithoutFraudScore(formData: FormData): Promise<void> {
  const access = await requireReviewAction("reviewer");
  await requireGuidelinesAck(access);
  const projectId = Number(formData.get("projectId") ?? 0);
  if (!isRealId(projectId)) return;
  await real(projectId, formData, skipFraudScore);
  redirect(back(projectId));
}

export async function banProject(formData: FormData): Promise<void> {
  const access = await requireReviewAction("owner");
  const projectId = Number(formData.get("projectId") ?? 0);
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 1000);
  if (!projectId) return;
  const returnTo = safeRedirectPath(formData.get("returnTo"), `/projects/${projectId}`);
  if (!reason) redirect(withNotice(returnTo, "error", "A reason is required to ban a project."));
  if (isRealId(projectId)) redirect(withNotice(returnTo, "error", "A real ship is banned with the Ban verdict in its spot check."));
  const unavailable = sampleActionRefusal();
  if (unavailable) redirect(withNotice(returnTo, "error", unavailable));
  patchProject(projectId, { banned_at: new Date().toISOString(), ban_reason: reason, ban_by: nameOf(access) });
  redirect(returnTo);
}
