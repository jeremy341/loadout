// Signed inbound webhook for fraud outcomes (Telescreen's "outcome.set" and "ping"). The signature is verified first. A payload that
// carries our external id (loadout-<seq>-<seconds>) for the ship's current submission is recorded as an append-only FraudCheck row
// and advances a parked ship, using the same rule as the poll in robert-sync.ts. An outcome for an earlier submission ("stale_cycle"),
// or one naming only a projectSeq ("cycle_unknown"), is answered with 202 and applies nothing, so the sender does not retry it. A
// payload without a match is read and answered honestly; nothing is invented.
//
// Secret: LOADOUT_FRAUD_WEBHOOK_SECRET (at least 16 characters, set locally only). Unset: 503, so the sender sees "not connected".
// Scheme: header x-loadout-signature = "sha256=" + hex HMAC-SHA256 of "<x-loadout-timestamp>.<raw body>". See
// lib/platform/integrations/webhook-signature.ts. Timestamps more than five minutes out are refused.
import { NextResponse } from "next/server";
import { databaseConfigured, db } from "@/lib/platform/db";
import { recordCheck } from "@/lib/platform/fraud/checks";
import { robertExternalId } from "@/lib/platform/fraud/robert";
import { verdictFor } from "@/lib/platform/fraud/robert-outcome";
import { advanceIfScored } from "@/lib/platform/fraud/robert-sync";
import { readCappedBody } from "@/lib/platform/media-limits";
import {
  WEBHOOK_MAX_BODY_BYTES,
  WEBHOOK_SIGNATURE_HEADER,
  WEBHOOK_TIMESTAMP_HEADER,
  verifyWebhook,
} from "@/lib/platform/integrations/webhook-signature";

export const dynamic = "force-dynamic";

type OutcomeBody = {
  event?: unknown;
  externalId?: unknown;
  projectSeq?: unknown;
  outcome?: { trustScore?: unknown; reviewedAt?: unknown; reason?: unknown; externalId?: unknown; projectSeq?: unknown };
  project?: { externalId?: unknown; projectSeq?: unknown };
};

type Reading = NonNullable<ReturnType<typeof verdictFor>>;

const reply = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status });

function isTooLarge(rawBody: string): boolean {
  return new TextEncoder().encode(rawBody).byteLength > WEBHOOK_MAX_BODY_BYTES;
}

// Null when the signature checks out; otherwise the refusal to send back.
function signatureRefusal(req: Request, rawBody: string): NextResponse | null {
  const verdict = verifyWebhook({
    secret: process.env.LOADOUT_FRAUD_WEBHOOK_SECRET,
    timestamp: req.headers.get(WEBHOOK_TIMESTAMP_HEADER),
    signature: req.headers.get(WEBHOOK_SIGNATURE_HEADER),
    rawBody,
  });
  if (verdict.ok) return null;
  if (verdict.reason === "not_configured") {
    return reply({ ok: false, state: "not_connected", error: "The fraud webhook is not configured in this environment." }, 503);
  }
  return reply({ ok: false, error: "Signature check failed." }, 401);
}

function parseBody(rawBody: string): OutcomeBody | null {
  try {
    const parsed: unknown = JSON.parse(rawBody);
    return parsed !== null && typeof parsed === "object" ? (parsed as OutcomeBody) : null;
  } catch {
    return null;
  }
}

// Our external id is loadout-<seq>-<seconds>: the ship's number and its submit time, one id per submission (robertExternalId).
function ourExternalId(value: unknown): { externalId: string; seq: number } | null {
  if (typeof value !== "string") return null;
  const match = /^loadout-(\d+)-\d+$/.exec(value);
  return match ? { externalId: value, seq: Number(match[1]) } : null;
}

function seqFromProjectSeq(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;
}

// What the payload names. An outcome is applied only by our full external id, which says which submission it scored. A bare
// projectSeq says nothing about the submission, so a late outcome for an earlier one could not be told apart from a current one; it
// is matched to the ship but never applied (state "cycle_unknown").
type Target = { externalId: string; seq: number } | { externalId: null; seq: number } | null;

function findTarget(body: OutcomeBody): Target {
  const ids = [body.externalId, body.outcome?.externalId, body.project?.externalId];
  const seqs = [body.projectSeq, body.outcome?.projectSeq, body.project?.projectSeq];
  const fromId = ids.map(ourExternalId).find((found) => found !== null);
  if (fromId) return fromId;
  const seq = seqs.map(seqFromProjectSeq).find((found) => found !== null);
  return seq ? { externalId: null, seq } : null;
}

type Applied = { recorded: boolean; advanced: boolean; state: string };
type Store = Parameters<Parameters<ReturnType<typeof db>["$transaction"]>[0]>[0];

async function applyOutcome(client: Store, target: NonNullable<Target>, reading: Reading, reviewedAt: string, note: string): Promise<Applied> {
  const project = await client.project.findFirst({ where: { seq: target.seq }, select: { id: true, seq: true, submittedAt: true } });
  if (!project) return { recorded: false, advanced: false, state: "unmatched_project" };
  if (target.externalId === null) return { recorded: false, advanced: false, state: "cycle_unknown" };
  // An outcome for an earlier submission of this ship is answered but not recorded, so it cannot move the current one.
  if (target.externalId !== robertExternalId(project.seq, project.submittedAt)) return { recorded: false, advanced: false, state: "stale_cycle" };
  const written = await recordCheck(
    {
      projectId: project.id,
      kind: "robert",
      status: reading.status,
      score: reading.score,
      summary: reading.summary,
      detail: { source: "webhook", externalId: target.externalId, reviewedAt, note },
    },
    client,
  );
  const advanced = await advanceIfScored(client, project.id, new Date());
  return { recorded: written.ok, advanced, state: "applied" };
}

const isDuplicate = (error: unknown) => (error as { code?: string } | null)?.code === "P2002";

// The verified signature is stored in the same transaction as the outcome it carries. A captured request replayed inside the
// timestamp tolerance finds its signature already stored and is not processed again (L3). If applying fails, the transaction
// rolls back the signature with it, so the sender's retry of the same request is applied instead of being called a duplicate.
// Two identical deliveries at once: the second waits on the unique key and then sees the first one's row.
async function applyOnce(signature: string, target: Target, reading: Reading, reviewedAt: string, note: string): Promise<Applied | "duplicate"> {
  if (!databaseConfigured()) return { recorded: false, advanced: false, state: target === null ? "unmatched" : "no_database" };
  try {
    return await db().$transaction(async (tx) => {
      await tx.webhookReplay.create({ data: { signature } });
      if (target === null) return { recorded: false, advanced: false, state: "unmatched" };
      return applyOutcome(tx, target, reading, reviewedAt, note);
    });
  } catch (error) {
    if (isDuplicate(error)) return "duplicate";
    throw error;
  }
}

function readOutcome(body: OutcomeBody): { reading: Reading; reviewedAt: string; note: string } | null {
  const reviewedAt = typeof body.outcome?.reviewedAt === "string" ? body.outcome.reviewedAt : new Date().toISOString();
  const reading = verdictFor({ trustScore: Number(body.outcome?.trustScore), note: "", reviewedAt, robertState: "decided" });
  // Plain text for reviewers only, cut to the length the poll keeps.
  const note = typeof body.outcome?.reason === "string" ? body.outcome.reason.slice(0, 2000) : "";
  return reading ? { reading, reviewedAt, note } : null;
}

// Events other than outcome.set are answered without touching anything.
function nonOutcomeReply(body: OutcomeBody): NextResponse | null {
  if (body.event === "ping") return reply({ ok: true });
  return body.event === "outcome.set" ? null : reply({ ok: true, ignored: true });
}

export async function POST(req: Request) {
  // Counted as it streams, so a huge body is refused without being buffered. The signature is checked over the exact bytes.
  const bytes = await readCappedBody(req, WEBHOOK_MAX_BODY_BYTES);
  if (bytes === null) return reply({ ok: false, error: "Body too large." }, 413);
  const rawBody = new TextDecoder().decode(bytes);
  if (isTooLarge(rawBody)) return reply({ ok: false, error: "Body too large." }, 413);

  const refusal = signatureRefusal(req, rawBody);
  if (refusal) return refusal;

  const body = parseBody(rawBody);
  if (!body) return reply({ ok: false, error: "Body is not valid JSON." }, 400);

  const early = nonOutcomeReply(body);
  if (early) return early;

  const outcome = readOutcome(body);
  if (!outcome) return reply({ ok: false, error: "No usable score in the outcome." }, 400);
  const { reading, reviewedAt, note } = outcome;

  // Only a verified signature is recorded, so an attacker cannot fill the replay table without the secret.
  const signature = req.headers.get(WEBHOOK_SIGNATURE_HEADER) ?? "";
  let applied: Applied | "duplicate";
  try {
    applied = await applyOnce(signature, findTarget(body), reading, reviewedAt, note);
  } catch (error) {
    // Nothing was kept, so the sender may retry the same request. Only the error name is logged; a message can carry row data.
    console.error("fraud-outcome: apply failed", (error as { name?: string } | null)?.name ?? "unknown");
    return reply({ ok: false, error: "The outcome could not be applied. Retry the delivery." }, 500);
  }
  if (applied === "duplicate") return reply({ ok: true, duplicate: true }, 200);
  const { recorded, advanced, state } = applied;

  // 202: the signature was verified. "applied" says whether a row or a status move actually happened; a staging reply never claims more.
  return reply({ ok: true, applied: recorded || advanced, state, recorded, advanced, score: reading.score, fraudStatus: reading.status }, 202);
}
