// Sends one YSWS submission record per person on an approved project to Airtable, as Pixl's pushProjectToAirtable does: on final
// approval and from the staff project page. Also deletes an erased person's rows. Server only.
//
// Nothing happens while LOADOUT_AIRTABLE_SYNC is not "on", except deletion, which only needs the connection to be set up.
// The records hold minors' personal data: nothing here logs or returns a field value.
import { deleteRecords, fetchSubmissionStates, pushRecord, type Fetch, type Held } from "./airtable";
import { birthdayOf } from "./birthday";
import { builderLabel } from "./builder-label";
import { db } from "./db";
import type { Env } from "./fraud/config";
import { submissionRecord } from "./integrations/airtable-record";
import { airtableSettings } from "./integrations/service-settings";
import { sharedJournalPath } from "./journal-share";
import { openLegalName } from "./legal-name";
import { openShipTo } from "./ship-to";
import { creditedByPerson } from "./team-credit";

type Options = { env?: Env; fetchImpl?: Fetch };
export type SendResult = { ok: true; sent: number } | { ok: false; error: string };

type Audit = { priorApprovedMinutes?: number; auditNote?: string; split?: unknown; newMinutesBy?: Record<string, number>; verdict?: string };

const minutesOf = (hours: number): number => Math.round(hours * 60);

async function loadShip(projectId: string) {
  return db().project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      ownerId: true,
      status: true,
      bannedAt: true,
      rejectedAt: true,
      archivedAt: true,
      heldAt: true,
      repoUrl: true,
      demoUrl: true,
      description: true,
      approvedMinutes: true,
      journalShareToken: true,
      journal: { select: { authorId: true, status: true, hours: true, reviewAction: true, keptMinutes: true, totalCutMinutes: true, lapseUrl: true, tracked: true } },
      collaborators: { where: { status: "accepted" }, orderBy: { createdAt: "asc" }, select: { personId: true } },
    },
  });
}

type Ship = NonNullable<Awaited<ReturnType<typeof loadShip>>>;

// The approval on record. `cycle` is the minutes approved before that ship: 0 for a first ship.
async function approvalOf(projectId: string): Promise<{ cycle: number; auditNote: string; at: Date | null; after: Audit }> {
  const rows = await db().auditEvent.findMany({
    where: { targetType: "project", targetId: projectId, action: "review.verdict" },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true, after: true },
  });
  const row = rows.find((item) => (item.after as Audit | null)?.verdict === "approved");
  const after = (row?.after ?? {}) as Audit;
  return { cycle: after.priorApprovedMinutes ?? 0, auditNote: after.auditNote ?? "", at: row?.createdAt ?? null, after };
}

// Each person's newly approved minutes for this ship, after any correction since. null: it cannot be worked out.
async function newMinutes(ship: Ship, approval: Awaited<ReturnType<typeof approvalOf>>, people: readonly string[]): Promise<Map<string, number> | null> {
  const out = new Map<string, number>();
  if (approval.cycle === 0) {
    const credited = creditedByPerson({ ownerId: ship.ownerId, approvedMinutes: ship.approvedMinutes, journals: ship.journal.map((entry) => ({ ...entry, minutes: minutesOf(entry.hours) })) });
    // A project sent back to review is approved in full again: hours already on a later ship's row are not counted twice.
    const later = await db().airtableSubmission.findMany({ where: { projectId: ship.id, cycle: { gt: 0 } }, select: { personId: true, minutes: true } });
    for (const id of people) out.set(id, Math.max(0, (credited.get(id)?.now ?? 0) - later.filter((row) => row.personId === id).reduce((sum, row) => sum + row.minutes, 0)));
    return out;
  }
  const by = approval.after.newMinutesBy;
  if (!by) {
    // Only the builder wrote in this ship.
    if (approval.after.split) return null;
    for (const id of people) out.set(id, id === ship.ownerId ? Math.max(0, ship.approvedMinutes - approval.cycle) : 0);
    return out;
  }
  const corrections = await db().auditEvent.findMany({
    where: { targetType: "project", targetId: ship.id, action: "review.correction", createdAt: { gt: approval.at! } },
    select: { after: true },
  });
  for (const id of people) out.set(id, by[id] ?? 0);
  for (const row of corrections) {
    const change = row.after as { personId?: string; keptMinutesBefore?: number; keptMinutesAfter?: number } | null;
    if (change?.personId && out.has(change.personId)) out.set(change.personId, out.get(change.personId)! + (change.keptMinutesAfter ?? 0) - (change.keptMinutesBefore ?? 0));
  }
  for (const [id, minutes] of out) out.set(id, Math.max(0, minutes));
  return out;
}

async function hackatimeRanges(projectId: string, personId: string): Promise<string> {
  const days = await db().shipHoursDay.findMany({
    where: { projectId, personId, seconds: { gt: 0 } },
    orderBy: [{ day: "asc" }, { hackatimeName: "asc" }],
    select: { hackatimeName: true, day: true },
  });
  const spans = new Map<string, { first: Date; last: Date }>();
  for (const { hackatimeName, day } of days) spans.set(hackatimeName, { first: spans.get(hackatimeName)?.first ?? day, last: day });
  const date = (day: Date) => `${day.getUTCMonth() + 1}/${day.getUTCDate()}/${day.getUTCFullYear()}`;
  return [...spans].map(([name, span]) => `${name} ${date(span.first)}-${date(span.last)}`).join(", ");
}

// The public journal link, for an auditor. Only with a configured https site address.
function journalUrl(ship: Ship, env: Env): string | null {
  if (!ship.journalShareToken || !ship.journal.some((entry) => !entry.tracked)) return null;
  try {
    const site = new URL(env.NEXT_PUBLIC_LOADOUT_SITE_URL?.trim() ?? "");
    return site.protocol === "https:" ? `${site.origin}${sharedJournalPath(ship.id, ship.journalShareToken)}` : null;
  } catch {
    return null;
  }
}

async function send(projectId: string, { env = process.env, fetchImpl }: Options): Promise<SendResult> {
  const ship = await loadShip(projectId);
  if (!ship || ship.status !== "approved" || ship.bannedAt || ship.rejectedAt || ship.archivedAt || ship.heldAt) {
    return { ok: false, error: "Only an approved project that is not held, rejected, archived or banned can be sent." };
  }
  const ids = [ship.ownerId, ...ship.collaborators.map((row) => row.personId).filter((id) => id !== ship.ownerId)];
  const rows = await db().person.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      email: true,
      handle: true,
      legalName: true,
      birthday: true,
      sealedBirthday: true,
      sealedAddress: true,
      bannedAt: true,
      hackatimeLink: { select: { hackatimeUserId: true } },
    },
  });
  const people = ids.flatMap((id) => rows.find((row) => row.id === id) ?? []);
  const approval = await approvalOf(ship.id);
  const minutes = await newMinutes(ship, approval, ids);
  if (!minutes) return { ok: false, error: "This approval was recorded before each person's hours were kept, so it has to be entered in Airtable by hand." };
  const duplicate = await db().fraudCheck.findFirst({ where: { projectId: ship.id, kind: "double-dip" }, orderBy: { checkedAt: "desc" }, select: { status: true, summary: true } });

  const errors: string[] = [];
  let sent = 0;
  for (const person of people) {
    const label = person.id === ship.ownerId ? "the builder" : "a collaborator";
    const own = minutes.get(person.id) ?? 0;
    const record = submissionRecord({
      project: ship,
      submitter: { email: person.email, bannedAt: person.bannedAt, hackatimeUserId: person.hackatimeLink?.hackatimeUserId },
      newApprovedMinutes: own,
      // Handles only: a display name starts as the legal name, and it would outlive its owner's erasure in teammates' rows.
      teamNames: people.map((row) => builderLabel(row.handle, row.id)),
      // The age justification on the verdict is about the builder.
      auditNote: person.id === ship.ownerId ? approval.auditNote : approval.auditNote.replace(/AGE JUSTIFICATION:[\s\S]*?(?=\n[A-Z ]+:|$)/, "AGE JUSTIFICATION:"),
      duplicateNote: duplicate?.status === "flagged" ? (duplicate.summary ?? "") : "",
      legalName: openLegalName(person.legalName, env),
      birthday: birthdayOf(person, env)?.toISOString().slice(0, 10),
      address: openShipTo(person.sealedAddress, env),
      hackatimeRanges: await hackatimeRanges(ship.id, person.id),
      lapseUrls: ship.journal.filter((entry) => entry.authorId === person.id && entry.lapseUrl).map((entry) => entry.lapseUrl!),
      journalUrl: journalUrl(ship, env),
    });
    if (!record.ok) {
      errors.push(`Left out ${label}: ${record.reason}.`);
      continue;
    }
    const key = { projectId: ship.id, personId: person.id, cycle: approval.cycle };
    const existing = await db().airtableSubmission.findUnique({ where: { projectId_personId_cycle: key }, select: { recordId: true } });
    const result = await pushRecord(record.fields, existing?.recordId ?? null, { env, fetchImpl });
    if (!result.ok) {
      errors.push(`Not sent for ${label}: ${result.error}`);
      continue;
    }
    const data = { recordId: result.recordId, minutes: own, sentAt: new Date() };
    try {
      await db().airtableSubmission.upsert({ where: { projectId_personId_cycle: key }, create: { ...key, ...data }, update: data });
      sent += 1;
    } catch {
      errors.push(`Sent for ${label}, but the row link was not saved: check Airtable for a duplicate before sending again.`);
    }
  }
  return errors.length === 0 ? { ok: true, sent } : { ok: false, error: errors.join(" ") };
}

// One send per project at a time in this process, so a double press updates the row instead of creating a second one.
const inFlight = new Map<string, Promise<SendResult>>();

export async function sendProjectToAirtable(projectId: string, options: Options = {}): Promise<SendResult> {
  if (!airtableSettings(options.env).syncOn) return { ok: false, error: "Sending to Airtable is switched off (LOADOUT_AIRTABLE_SYNC)." };
  const before = inFlight.get(projectId) ?? Promise.resolve();
  const next = before.then(async (): Promise<SendResult> => {
    try {
      return await send(projectId, options);
    } catch {
      // A database message can quote a stored value, so none is passed on or logged.
      return { ok: false, error: "The records could not be sent." };
    }
  });
  inFlight.set(projectId, next);
  try {
    return await next;
  } finally {
    if (inFlight.get(projectId) === next) inFlight.delete(projectId);
  }
}

// After a final approval has committed. Never throws: the staff project page has a button to send again.
export async function sendOnApproval(projectId: string, options: Options = {}): Promise<void> {
  if (!airtableSettings(options.env).syncOn) return;
  const result = await sendProjectToAirtable(projectId, options);
  if (!result.ok) console.warn("airtable.send_failed");
}

export type AirtablePersonState = {
  personId: string;
  sentAt: Date | null;
  minutes: number | null;
  state: "not-sent" | "sent" | "submitted" | "missing" | "unknown";
  /** The same figure as it stands today, after any correction since it was sent. */
  nowMinutes?: number | null;
  /** What the Airtable row holds now, including any hours HQ overrode. */
  held?: Held;
};

// What the staff project page shows for the current ship. null while the switch is off.
// withNotes is false for someone on the project: they don't read the review's justifications about themselves.
export async function airtableStatus(projectId: string, { env, fetchImpl, withNotes = true }: Options & { withNotes?: boolean } = {}): Promise<AirtablePersonState[] | null> {
  if (!airtableSettings(env).syncOn) return null;
  const ship = await db().project.findUnique({
    where: { id: projectId },
    select: { ownerId: true, collaborators: { where: { status: "accepted" }, orderBy: { createdAt: "asc" }, select: { personId: true } } },
  });
  if (!ship) return null;
  const approval = await approvalOf(projectId);
  const { cycle } = approval;
  const sent = await db().airtableSubmission.findMany({ where: { projectId, cycle }, select: { personId: true, recordId: true, minutes: true, sentAt: true } });
  const lookups = await fetchSubmissionStates(sent.map((row) => row.recordId), { env, fetchImpl, withHeld: true });
  const ids = [...new Set([ship.ownerId, ...ship.collaborators.map((row) => row.personId)])];
  const full = sent.length ? await loadShip(projectId) : null;
  const current = full ? await newMinutes(full, approval, ids) : null;
  return ids.map((personId) => {
    const row = sent.find((item) => item.personId === personId);
    if (!row) return { personId, sentAt: null, minutes: null, state: "not-sent" };
    const lookup = lookups.get(row.recordId);
    const state = lookup?.kind === "found" ? (lookup.submitted ? "submitted" : "sent") : lookup?.kind === "missing" ? "missing" : "unknown";
    return { personId, sentAt: row.sentAt, minutes: row.minutes, state, nowMinutes: current?.get(personId) ?? row.minutes, ...(lookup?.kind === "found" && lookup.held ? { held: withNotes ? lookup.held : { ...lookup.held, notes: [] } } : {}) };
  });
}

// Deletes the Airtable rows of every erased account. Run after an erasure and again by the erasure job, so a row Airtable refused
// is tried again. A row already forwarded to the Unified Database is out of reach from here.
export async function purgeErasedAirtableRows({ env, fetchImpl }: Options = {}): Promise<void> {
  if (!airtableSettings(env).connection) return;
  try {
    const held = await db().airtableSubmission.findMany({ distinct: ["personId"], select: { personId: true } });
    if (held.length === 0) return;
    const erased = await db().erasureRequest.findMany({ where: { personId: { in: held.map((row) => row.personId) }, status: "done" }, select: { personId: true } });
    if (erased.length === 0) return;
    const rows = await db().airtableSubmission.findMany({ where: { personId: { in: erased.map((row) => row.personId) } }, select: { recordId: true } });
    const { deleted, failed } = await deleteRecords(rows.map((row) => row.recordId), { env, fetchImpl });
    if (deleted.length > 0) await db().airtableSubmission.deleteMany({ where: { recordId: { in: deleted } } });
    if (failed.length > 0) console.warn("airtable.erasure_delete_failed", { rows: failed.length });
  } catch {
    console.warn("airtable.erasure_delete_failed");
  }
}
