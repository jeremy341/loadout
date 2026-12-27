// Real ships for the reviewer desk. The desk keeps Pixl's row shapes (snake_case, numeric ids, status strings, handles for people),
// so this file turns the database rows of lib/platform/review-data.ts into those shapes. Nothing here writes: the actions in
// lib/platform/review-actions.ts do, and reviewer-dash/app/actions-review.ts forwards to them for a real ship.
//
// Ids: a real ship's desk id is Project.seq, a real journal's is JournalEntry.seq. Both start at 100000, so they never meet the
// sample ships (ids below 4000). isRealId() tells them apart.
// People: Pixl compares Slack ids. Here the staff id stands in (staffIdFor): the Person id, or the sample handle of a local test
// account, the same value the session carries, so a reviewer recognises their own claim, hold and verdicts. Where a row is read by
// a person it is a "Name (staff id)" label (labelOf). The real authorisation always uses Person ids.
//
// Status words: submitted and in-review are Pixl's "shipped" (a reviewer's lock is the claim, not a status); second-pass is
// "second_review" (with first_pass_verdict "banned" for a ban proposal); fraud-review (parked for its fraud score) is
// "fraud_review"; needs-changes is "needs_changes".
//
// Sample ships are shown outside production, or when LOADOUT_REVIEWER_SAMPLES=1 explicitly opts them into production.

import { CLAIM_MAX_MINUTES } from "@/lib/platform/review-rules";
import { cache } from "react";
import { isRealReviewId, REAL_REVIEW_ID_BASE, reviewerSamplesOn } from "./reviewerSamples";
import { assignmentView, listAuditProjects, listDeskPeople, listDeskShips, listShipAudits, loadDeskJournals, pageShipAuditRows, type DeskListShip, type DeskShip, type ShipAudit } from "@/lib/platform/review-data";
import { db } from "@/lib/platform/db";
import { isReviewVerdict } from "./reviewStats";
import { PAYOUT_REMOVED_ACTION } from "@/lib/platform/payout-removal";
import { withoutRemovedPasses } from "./endingScore";
import { answersFromAudit } from "@/lib/platform/review-fields";
import { SCORE_NOT_RUN } from "@/lib/platform/fraud/no-score";
import { isFinalResubmit, submissionDeadline } from "@/lib/platform/submission-deadline";
import type { CollaboratorRow, JournalRow, ProjectNoteRow, ProjectRow, ReviewAuditRow, UserRow } from "./db";
import { staffIdFor } from "./sample/role-grants";

export const REAL_ID_BASE = REAL_REVIEW_ID_BASE;
export const isRealId = isRealReviewId;

export function sampleShipsOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return reviewerSamplesOn(env);
}

// "Name (staff id)": staffName() shows the name, and slackIdFromLabel() groups and matches by the id.
export const labelOf = (name: string, handle: string): string => (handle ? `${name.trim() || handle} (${handle})` : "");

export type StaffPerson = { handle: string; name: string };
export async function staffPeople(ids: readonly string[]): Promise<Map<string, StaffPerson>> {
  const people = await listDeskPeople(ids);
  return new Map([...people].map(([id, person]) => [id, { handle: staffIdFor(id, person.email), name: person.displayName }]));
}

const iso = (date: Date | null | undefined): string | null => (date ? date.toISOString() : null);

export type RealSnapshot = {
  ships: DeskListShip[];
  projects: ProjectRow[];
  // What the queues total for each ship: the entries' hours only. The entries themselves are loadRealJournals().
  journalHours: (projectId: number) => Pick<JournalRow, "hours" | "approved_hours">[];
  users: Map<string, UserRow & { hackatime_token: string | null }>;
  handleOf: (personId: string | null | undefined) => string;
  shipFor: (projectId: number) => DeskListShip | null;
};

const BASE_USER = {
  oauth_provider: "loadout",
  real_name: "",
  first_name: "",
  last_name: "",
  email: null,
  avatar_url: null,
  skin: "",
  pixels: 0,
  address_line1: "",
  address_line2: "",
  address_city: "",
  address_state: "",
  address_postal: "",
  address_country: "",
} as const;

// The status the reviewer pages show for a desk ship's own status. Search uses it too, so both read one mapping.
export function reviewStatusOf(shipStatus: string): string {
  if (shipStatus === "submitted" || shipStatus === "in-review") return "shipped";
  if (shipStatus === "second-pass") return "second_review";
  if (shipStatus === "fraud-review") return "fraud_review";
  if (shipStatus === "needs-changes") return "needs_changes";
  return shipStatus;
}

export function projectRow(
  ship: Omit<DeskShip, "journals">,
  handleOf: (id: string | null | undefined) => string,
  nameOf: (id: string | null | undefined) => string = () => "",
): ProjectRow {
  const labelFor = (id: string | null | undefined): string => (id ? labelOf(nameOf(id), handleOf(id)) : "");
  const second = ship.status === "second-pass";
  const proposedBan = second && !!ship.proposedBanBy;
  const status = reviewStatusOf(ship.status);
  const claimTouch = ship.facts.claimHeartbeatAt ?? ship.facts.claimedAt;
  // Past its hard limit a claim holds nothing, however fresh its last heartbeat (review-rules.ts claimState).
  const claimant = ship.facts.claimedAt && Date.now() - ship.facts.claimedAt.getTime() >= CLAIM_MAX_MINUTES * 60_000 ? null : ship.facts.claimedBy;
  const view = assignmentView(ship, new Date());
  const reshipped = ship.reshippedAt ?? ship.submittedAt;
  return {
    id: ship.seq,
    user_id: ship.owner.id,
    name: ship.title,
    description: ship.description,
    capability_statement: ship.capabilityStatement,
    open_source_license: ship.openSourceLicense,
    repo_url: ship.repoUrl,
    demo_url: ship.demoUrl,
    hackatime_projects: [],
    // There is no Hackatime link yet, so no tracked time: the claimed hours are the builder's journal hours.
    hackatime_seconds: 0,
    status,
    review_note: ship.reviewNote ?? "",
    review_note_by: "",
    approved_hours: ship.status === "approved" ? ship.approvedMinutes / 60 : null,
    // Hours approved before are never paid again, however the project came back: the server counts them on every verdict.
    prior_approved_hours: ship.status !== "approved" ? ship.approvedMinutes / 60 : 0,
    image_url: "",
    level: 1,
    track: ship.track,
    ai_use_categories: ship.aiUseCategories,
    ai_estimated_percent: ship.aiEstimatedPercent,
    ai_generated_description: ship.aiGeneratedDescription,
    fit_gate_outcome: ship.fitGateOutcome,
    fit_gate_at: iso(ship.fitGateAt),
    project_type: null,
    is_game: false,
    kind: ship.kind,
    needs_funding: false,
    funding_usd: 0,
    funding_deducted_px: 0,
    bom_url: "",
    cart_screenshot_urls: [],
    // The builder's AI declaration: any category but "no-ai" counts as AI used, so the desk's undisclosed-AI warning (AI-signed commits
    // with no declaration) only fires when the builder declared none.
    used_ai: (ship.aiUseCategories ?? []).some((category) => category !== "no-ai") || (ship.aiEstimatedPercent ?? 0) > 0,
    ai_notes: ship.aiGeneratedDescription ?? "",
    ai_review_status: "done",
    ai_review_started_at: null,
    ai_review_summary: "",
    ai_review_findings: null,
    ai_review_error: "",
    is_update: ship.isUpdate,
    update_notes: ship.changeNote ?? "",
    ship_note: "",
    other_ysws: false,
    other_ysws_notes: "",
    system_note: "",
    imported_ysws_entry_id: null,
    imported_from_ysws: null,
    imported_ysws_hours: null,
    imported_ysws_approved_at: null,
    archived_at: iso(ship.archivedAt),
    rejected_at: iso(ship.rejectedAt),
    reject_reason: ship.rejectReason ?? "",
    reject_by: labelFor(ship.rejectBy),
    reverted_at: iso(ship.revertedAt),
    banned_at: iso(ship.bannedAt),
    ban_reason: ship.status === "banned" ? (ship.proposedBanReason ?? "") : "",
    ban_by: "",
    // Not carried in the desk rows: the ship page reads the link on its own (app/_components/JournalShareLink.tsx).
    journal_share_token: null,
    reviewing_by: claimant ? handleOf(claimant) : "",
    reviewing_at: iso(claimTouch),
    first_pass_by: labelFor(proposedBan ? ship.proposedBanBy : ship.firstPassBy),
    first_pass_at: iso(ship.firstPassAt),
    first_pass_note: ship.firstPassNote ?? "",
    first_pass_hours: ship.firstPassMinutes != null ? ship.firstPassMinutes / 60 : null,
    first_pass_ai_hours: ship.firstPassAiMinutes != null ? ship.firstPassAiMinutes / 60 : null,
    first_pass_verdict: proposedBan ? "banned" : ship.firstPassBy ? "approved" : null,
    second_pass_by: labelFor(ship.triageBy),
    second_pass_at: iso(ship.triageAt),
    second_pass_note: ship.triageNote ?? "",
    second_pass_hours: null,
    second_pass_verdict: ship.triage === "not-fraud" ? "not_fraud" : ship.triage === "fraud" ? "fraud" : null,
    shipped_at: iso(reshipped),
    first_shipped_at: iso(ship.firstShippedAt ?? ship.submittedAt),
    created_at: ship.createdAt.toISOString(),
    sidequest_id: null,
    trial_prize_order_id: null,
    eligibility_attested: true,
    is_peak: !!ship.flagshipAt,
    final_resubmit: (status === "shipped" || status === "second_review") && isFinalResubmit(ship, submissionDeadline()),
    robert_project_id: null,
    robert_submitted_at: null,
    robert_trust_score: null,
    robert_note: null,
    robert_reviewed_at: null,
    robert_state: null,
    robert_outcome: null,
    robert_outcome_at: null,
    robert_error: "",
    airtable_record_id: null,
    // The desk keeps Pixl's three column names; the database stores which of the three are ticked.
    second_pass_telescreen_checked: ship.secondPassChecks.includes("time"),
    second_pass_hours_deflated: ship.secondPassChecks.includes("hours"),
    second_pass_heartbeats_added: ship.secondPassChecks.includes("evidence"),
    hours_extended_since: null,
    hours_extended_by: "",
    hours_extended_note: "",
    deflation_reason: "",
    hours_deflated_at: null,
    hours_deflated_by: "",
    hold_at: iso(ship.heldAt),
    hold_by: labelFor(ship.heldBy),
    hold_reason: ship.holdReason ?? "",
    assigned_reviewer_slack_id: view.locked || ship.status === "needs-changes" ? handleOf(ship.assignedTo) : "",
    assigned_at: iso(ship.reshippedAt),
    assignment_reminded_at: iso(ship.assignmentRemindedAt),
    spot_checked_at: null,
    spot_checked_by: "",
    review_draft: null,
    review_draft_by: "",
    review_draft_at: null,
  };
}

export const loadReal = cache(async (): Promise<RealSnapshot> => {
  const ships = await listDeskShips();
  const ids = ships.flatMap((ship) => [ship.owner.id, ship.facts.claimedBy, ship.firstPassBy, ship.heldBy, ship.assignedTo, ship.proposedBanBy, ship.triageBy, ...ship.journals.map((entry) => entry.authorId)]);
  const people = await staffPeople(ids.filter((id): id is string => !!id));
  const handleOf = (id: string | null | undefined): string => (id ? (people.get(id)?.handle ?? id) : "");
  const nameOf = (id: string | null | undefined): string => (id ? (people.get(id)?.name ?? "") : "");
  const users = new Map<string, UserRow & { hackatime_token: string | null }>();
  for (const ship of ships) {
    if (users.has(ship.owner.id)) continue;
    users.set(ship.owner.id, {
      ...BASE_USER,
      id: ship.owner.id,
      oauth_id: ship.owner.id,
      display_name: ship.owner.displayName,
      slack_id: handleOf(ship.owner.id),
      created_at: ship.createdAt.toISOString(),
      birthday: ship.owner.birthday ? ship.owner.birthday.toISOString().slice(0, 10) : null,
      hackatime_token: null,
    });
  }
  const byId = new Map(ships.map((ship) => [ship.seq, ship]));
  const journalHours: RealSnapshot["journalHours"] = (id) => (byId.get(id)?.journals ?? []).map((entry) => ({ hours: entry.hours, approved_hours: keptHours(entry.keptMinutes) }));
  return { ships, projects: ships.map((ship) => projectRow(ship, handleOf, nameOf)), journalHours, users, handleOf, shipFor: (id) => byId.get(id) ?? null };
});

const keptHours = (keptMinutes: number | null): number | null => (keptMinutes != null ? keptMinutes / 60 : null);

// One ship's journal entries in the desk's words, oldest first. A ship the desk does not list has none.
export const loadRealJournals = cache(async (seq: number): Promise<JournalRow[]> => {
  const ship = (await loadReal()).shipFor(seq);
  if (!ship) return [];
  return (await loadDeskJournals(seq)).map((entry) => journalRow(ship, entry));
});

// The teams of real ships, accepted and invited ("pending" in the desk's words). Read from the rows and not from the ship's facts,
// which drop a teammate who holds a self-review exception.
export async function realCollaborators(seqs: readonly number[]): Promise<CollaboratorRow[]> {
  if (seqs.length === 0) return [];
  const rows = await db().projectCollaborator.findMany({
    where: { project: { seq: { in: [...seqs] } }, status: { in: ["invited", "accepted"] } },
    select: { personId: true, status: true, invitedById: true, project: { select: { seq: true } } },
    orderBy: [{ createdAt: "asc" }, { personId: "asc" }],
  });
  if (rows.length === 0) return [];
  const people = await staffPeople(rows.map((row) => row.personId));
  return rows.map((row, index) => {
    const person = people.get(row.personId);
    const name = person?.name ?? "";
    return {
      id: index + 1,
      project_id: row.project.seq,
      user_id: row.personId,
      invited_by: row.invitedById,
      status: row.status === "accepted" ? "accepted" : "pending",
      hackatime_projects: [],
      hackatime_seconds: 0,
      approved_hours: null,
      users: { id: row.personId, display_name: name, real_name: "", slack_id: person?.handle ?? row.personId },
    };
  });
}

// One journal entry as the desk shows it.
export function journalRow(ship: Pick<DeskShip, "seq" | "status">, entry: DeskShip["journals"][number]): JournalRow {
  const kept = entry.keptMinutes;
  const cut = kept != null && kept < entry.minutes;
  return {
    id: entry.seq,
    project_id: ship.seq,
    user_id: entry.authorId,
    title: entry.title,
    content: entry.body,
    hours: entry.hours,
    approved_hours: keptHours(kept),
    deflation_reason: cut ? (entry.reviewReason ?? "") : null,
    review_action: entry.reviewAction,
    created_at: entry.createdAt.toISOString(),
    edited_at: entry.editedAt?.toISOString() ?? null,
    lapse_url: entry.lapseUrl,
    lapse_verified: entry.lapseVerified,
    // While the ship is under review again, an entry approved before belongs to an earlier ship.
    earlier_ship: entry.status === "approved" && ship.status !== "approved",
    tracked: entry.tracked,
  };
}

// ---- History and notes, from the audit rows ----

// The rows that are history: verdicts and the moves that undo one. Claims and heartbeats are not read.
export const HISTORY_ACTIONS = ["review.verdict", "review.ban", "review.sendback", "review.unship", "review.ban_lift", "review.correction", "review.revert"] as const;
const NOTE_ACTION = "review.note";
// An edit is its own row, so what a note said before stays on record. The newest edit by the note's writer is what shows.
const NOTE_EDIT_ACTION = "review.note_edit";
// Rows whose verdict is the action itself (older unship rows carry none).
const ACTION_VERDICT: Record<string, string> = { "review.unship": "unshipped", "review.ban_lift": "ban_lifted", "review.correction": "hours_corrected", "review.revert": "reverted" };
const VERDICTS = new Set(["first_pass_approved", "approved", "needs_changes", "first_pass_banned", "banned", "ban_overturned", "sent_back", "unshipped", "ban_lifted", "hours_corrected", "reverted"]);
const OFF_DESK = new Set(["draft"]);

const verdictOfRow = (row: ShipAudit): string => ACTION_VERDICT[row.action] ?? String(row.after.verdict ?? "");

// A correction's note says what changed: its hours are not in approved_hours, so no total counts them a second time.
function correctionNote(row: ShipAudit): string {
  const hours = (minutes: unknown): string => `${Math.round((Number(minutes) / 60) * 100) / 100}h`;
  const { keptMinutesBefore, keptMinutesAfter, approvedMinutes } = row.after;
  // One person's hours before and after. Older rows were per journal entry and read the same way.
  const entry = typeof keptMinutesBefore === "number" ? `One person's hours: ${hours(keptMinutesBefore)} to ${hours(keptMinutesAfter)}. ` : "";
  const total = typeof approvedMinutes === "number" ? `Approved total is now ${hours(approvedMinutes)}. ` : "";
  return `${entry}${total}${row.reason}`;
}

async function auditRowsFrom(rows: readonly ShipAudit[]): Promise<{ audits: ReviewAuditRow[]; notes: ProjectNoteRow[] }> {
  const projects = await listAuditProjects(rows.map((row) => row.projectId));
  const people = await staffPeople([...rows.map((row) => row.actorId), ...[...projects.values()].map((project) => project.ownerId)]);
  const audits: ReviewAuditRow[] = [];
  const notes: ProjectNoteRow[] = [];
  const edits = new Map<string, ShipAudit>();
  for (const row of rows) {
    if (row.action !== NOTE_EDIT_ACTION) continue;
    const key = `${String(row.after.noteId ?? "")}:${row.actorId}`;
    const held = edits.get(key);
    if (!held || held.createdAt < row.createdAt) edits.set(key, row);
  }
  rows.forEach((row, index) => {
    const project = projects.get(row.projectId);
    if (!project) return;
    const actor = people.get(row.actorId);
    const label = labelOf(actor?.name ?? "", actor?.handle ?? row.actorId);
    const after = row.after;
    if (row.action === NOTE_ACTION) {
      const file = typeof after.image === "string" ? after.image.split("/").pop() : "";
      const edited = edits.get(`${row.id}:${row.actorId}`);
      notes.push({ id: 200_000 + index, project_id: project.seq, author: label, body: String(edited?.after.body ?? after.body ?? row.reason), image_url: file ? `/api/projects/${project.seq}/note-images/${file}` : null, created_at: row.createdAt.toISOString(), author_id: row.actorId, note_key: row.id, edited_at: edited?.createdAt.toISOString() ?? null });
      return;
    }
    const verdict = verdictOfRow(row);
    if (!VERDICTS.has(verdict)) return;
    const approvedMinutes = typeof after.approvedMinutes === "number" ? after.approvedMinutes : null;
    audits.push({
      id: 200_000 + index,
      project_id: project.seq,
      user_id: project.ownerId,
      actor_id: row.actorId,
      on_desk: !OFF_DESK.has(project.status),
      reviewer: label,
      verdict,
      note: verdict === "hours_corrected" ? correctionNote(row) : row.reason,
      audit_note: String(after.auditNote ?? ""),
      person_ai_minutes: after.personAiMinutes && typeof after.personAiMinutes === "object" ? (after.personAiMinutes as Record<string, number>) : undefined,
      claimed_hours: typeof after.claimedMinutes === "number" ? after.claimedMinutes / 60 : null,
      approved_hours: verdict === "approved" || verdict === "first_pass_approved" || verdict === "ban_overturned" ? (approvedMinutes ?? 0) / 60 : null,
      prior_hours: typeof after.priorApprovedMinutes === "number" ? after.priorApprovedMinutes / 60 : 0,
      repo_opened: after.repoOpened === true,
      demo_opened: after.demoOpened === true,
      repo_seconds: Number(after.repoSeconds) || 0,
      demo_seconds: Number(after.demoSeconds) || 0,
      total_seconds: Number(after.totalSeconds) || 0,
      field_answers: answersFromAudit(after.fieldAnswers),
      no_fraud_score: after.fraudScore === SCORE_NOT_RUN,
      created_at: row.createdAt.toISOString(),
      player_name: people.get(project.ownerId)?.name ?? "",
      project_name: project.title,
    });
  });
  return { audits, notes };
}

// Every verdict on every ship, newest first.
export const loadAudits = cache(async () => auditRowsFrom(await listShipAudits({ actions: HISTORY_ACTIONS })));

// One page of the verdicts, read from the database a page at a time. `reviewsOnly` leaves out unships, reverts and other moves
// that are nobody's review.
export async function pageAudits(filter: {
  actorIds?: readonly string[];
  reviewsOnly?: boolean;
  range: (total: number) => { skip: number; take: number };
}): Promise<{ audits: ReviewAuditRow[]; total: number }> {
  const { rows, total } = await pageShipAuditRows({
    actions: HISTORY_ACTIONS,
    actionVerdicts: ACTION_VERDICT,
    verdicts: [...VERDICTS].filter((verdict) => !filter.reviewsOnly || isReviewVerdict(verdict)),
    actorIds: filter.actorIds,
    range: filter.range,
  });
  return { audits: (await auditRowsFrom(rows)).audits, total };
}

// One project's verdicts and notes.
export const loadProjectAudits = cache(async (seq: number): Promise<{ audits: ReviewAuditRow[]; notes: ProjectNoteRow[] }> => {
  const ship = (await loadReal()).shipFor(seq);
  if (!ship) return { audits: [], notes: [] };
  return auditRowsFrom(await listShipAudits({ projectId: ship.id, actions: [...HISTORY_ACTIONS, NOTE_ACTION, NOTE_EDIT_ACTION] }));
});

// The verdicts the figures count: a first pass whose pay was taken back is left out, as the ending score leaves it out.
export const loadCountedAudits = cache(async (): Promise<ReviewAuditRow[]> => {
  const [rows, removals] = await Promise.all([
    listShipAudits({ actions: HISTORY_ACTIONS }),
    db().auditEvent.findMany({ where: { targetType: "project", action: PAYOUT_REMOVED_ACTION }, select: { targetId: true, after: true, createdAt: true } }),
  ]);
  const standing = withoutRemovedPasses(
    rows.map((row) => ({ reviewerId: row.actorId, projectId: row.projectId, verdict: verdictOfRow(row), at: row.createdAt, row })),
    removals.map((row) => ({ reviewerId: String(((row.after ?? {}) as Record<string, unknown>).reviewerId ?? ""), projectId: row.targetId, at: row.createdAt })),
  );
  return (await auditRowsFrom(standing.map((review) => review.row))).audits;
});
