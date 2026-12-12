// The channel invites the Slack bot sends, and the Slack id write that the main invite follows. Server only (uses the database). The rules
// are in channel-invites.ts; the queue rows are written by enqueueChannelInvite in outbox-data.ts. Each function takes an optional database
// client as its last argument. The client is resolved (db() when none is passed) inside the step that needs it, after the switch check and
// inside the try, so with the switch off nothing touches the database and a database that cannot be reached is logged, never thrown.
//
// API:
//   storeSlackId(personId, slackId, client?)          the write sign-in has always made; when the stored id went from empty to set, queues the main invite
//   queueChannelInvite(channel, personId, client?)    reports queued, already, skipped or failed; never throws
//   queueReviewInvite(personId, client?)              after a ship is submitted: queues the review invite once the person has a shipped project
//   backfillCandidates(channel, client?) -> Candidate[]   main: everyone with a Slack id; review: those who have submitted a project; never a banned person
//   runChannelInviteBackfill(args, client?)          reports actual outcomes or dry-run predictions
import type { PrismaClient } from "../../generated/prisma/client";
import { db } from "../db";
import { checkPersonSlackId } from "./auth";
import { channelInvitesOn, inviteDedupe, slackIdJustSet, type BackfillArgs, type InviteChannel } from "./channel-invites";
import { enqueueChannelInvite, inviteCanRequeue } from "./outbox-data";
import { canonicalStatus } from "../ship";

export type Candidate = { id: string; slackId: string };

// The statuses a project can only reach by being submitted. A submit also sets firstShippedAt, which the live invite reads.
const SUBMITTED_STATUSES: readonly string[] = ["submitted", "in-review", "second-pass", "needs-changes", "approved", "banned"];
const SUBMISSION_FIELDS = { status: true, firstShippedAt: true } as const;

// The same people the live invite reaches. The status is read too, for older rows with no firstShippedAt, and is canonicalised first so a
// legacy spelling ("Approved", "needs_changes") still counts.
function isSubmittedProject(project: { status: string; firstShippedAt: Date | null }): boolean {
  return project.firstShippedAt !== null || SUBMITTED_STATUSES.includes(canonicalStatus(project.status));
}

// The log names the kind of failure only. A database message can carry a row's values, so it is never written to the log.
function failureKind(error: unknown): string {
  if (!(error instanceof Error)) return "unknown";
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? `${error.name}:${code}` : error.name;
}

async function writeSlackId(personId: string, slackId: string, client?: PrismaClient): Promise<boolean> {
  try {
    await (client ?? db()).person.update({ where: { id: personId }, data: { slackId } });
    return true;
  } catch (error) {
    // A unique clash (another account holds this Slack id) or a failed write never blocks sign-in, but it is logged.
    console.warn("channel_invite.slack_id_not_stored", failureKind(error));
    return false;
  }
}

// Undefined when the read fails: the invite is then not decided, so a failed read never queues one.
async function previousSlackId(personId: string, client?: PrismaClient): Promise<string | null | undefined> {
  try {
    const row = await (client ?? db()).person.findUnique({ where: { id: personId }, select: { slackId: true } });
    return row?.slackId ?? null;
  } catch {
    return undefined;
  }
}

export async function storeSlackId(personId: string, slackId: string, client?: PrismaClient): Promise<void> {
  if (!channelInvitesOn()) {
    await writeSlackId(personId, slackId, client);
    return;
  }
  const previous = await previousSlackId(personId, client);
  const stored = await writeSlackId(personId, slackId, client);
  if (!stored || previous === undefined) return;
  if (slackIdJustSet(previous, slackId)) await queueChannelInvite("main", personId, client);
}

type InviteOutcome = "queued" | "already" | "skipped" | "failed";
type BackfillOutcome = InviteOutcome | "wouldQueue";

async function eligibleInviteSlackId(personId: string, client: PrismaClient): Promise<string | null> {
  const person = await client.person.findUnique({ where: { id: personId }, select: { slackId: true, bannedAt: true } });
  if (!person || person.bannedAt) return null;
  const slackId = checkPersonSlackId(person.slackId, "slackId");
  return slackId.ok ? slackId.value : null;
}

export async function queueChannelInvite(channel: InviteChannel, personId: string, client?: PrismaClient): Promise<InviteOutcome> {
  if (!channelInvitesOn()) return "skipped";
  try {
    const c = client ?? db();
    const slackId = await eligibleInviteSlackId(personId, c);
    if (!slackId) return "skipped";
    return await enqueueChannelInvite(channel, personId, slackId, { client: c });
  } catch (error) {
    console.warn("channel_invite.not_queued", failureKind(error));
    return "failed";
  }
}

// The dedupe key keeps the review invite to one per person, so it is safe to attempt on every submitted ship.
export async function queueReviewInvite(personId: string, client?: PrismaClient): Promise<void> {
  if (!channelInvitesOn()) return;
  try {
    const c = client ?? db();
    const shipped = await c.project.count({ where: { ownerId: personId, firstShippedAt: { not: null } } });
    if (shipped > 0) await queueChannelInvite("review", personId, c);
  } catch (error) {
    console.warn("channel_invite.review_not_queued", failureKind(error));
  }
}

function toCandidates(rows: readonly { id: string; slackId: string | null }[]): Candidate[] {
  return rows.flatMap((row) => (row.slackId ? [{ id: row.id, slackId: row.slackId }] : []));
}

export async function backfillCandidates(channel: InviteChannel, client?: PrismaClient): Promise<Candidate[]> {
  const c = client ?? db();
  const live = { bannedAt: null, slackId: { not: null } };
  if (channel === "main") {
    return toCandidates(await c.person.findMany({ where: live, select: { id: true, slackId: true }, orderBy: { createdAt: "asc" } }));
  }
  const rows = await c.person.findMany({
    where: live,
    select: { id: true, slackId: true, projects: { select: SUBMISSION_FIELDS } },
    orderBy: { createdAt: "asc" },
  });
  return toCandidates(rows.filter((row) => row.projects.some(isSubmittedProject)));
}

async function stillSubmitted(personId: string, client: PrismaClient): Promise<boolean> {
  const projects = await client.project.findMany({ where: { ownerId: personId }, select: SUBMISSION_FIELDS });
  return projects.some(isSubmittedProject);
}

async function backfillInvite(args: BackfillArgs, person: Candidate, client: PrismaClient): Promise<BackfillOutcome> {
  try {
    const slackId = await eligibleInviteSlackId(person.id, client);
    if (slackId !== person.slackId) return "skipped";
    if (args.channel === "review" && !(await stillSubmitted(person.id, client))) return "skipped";
    if (args.apply) return await enqueueChannelInvite(args.channel, person.id, slackId, { client, retryFailed: true });

    const row = await client.botOutbox.findUnique({
      where: { dedupeKey: inviteDedupe(args.channel, person.id) },
      select: { status: true },
    });
    return !row || inviteCanRequeue(row.status, true) ? "wouldQueue" : "already";
  } catch {
    return "failed";
  }
}

export async function runChannelInviteBackfill(args: BackfillArgs, client?: PrismaClient) {
  const c = client ?? db();
  const counts: Record<BackfillOutcome, number> = { queued: 0, already: 0, skipped: 0, failed: 0, wouldQueue: 0 };
  const listed: { slackId: string; outcome: BackfillOutcome }[] = [];
  for (const person of await backfillCandidates(args.channel, c)) {
    const outcome = await backfillInvite(args, person, c);
    counts[outcome] += 1;
    if (args.list) listed.push({ slackId: person.slackId, outcome });
  }
  return { counts, listed };
}
