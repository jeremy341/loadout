import { db, dbEnabled, tsStr } from "../db/client.js";
import { runtime } from "../runtime.js";
import { sql } from "../db/client.js";
import type { DecisionKind, DecisionRow, EvidenceRow, JournalRow, ShipRow, ShipStatus } from "./types.js";
import { TERMINAL_STATUSES } from "./types.js";
import { audit } from "../audit.js";
import { isAdmin } from "../slack/access.js";

// Ship persistence (SPEC §6.5).
//
// Every state change is a CONDITIONAL UPDATE, exactly like the ticket state machine: the
// expected current status goes in the WHERE clause, so two helpers pressing the same
// button cannot both win and both DM the author. The loser gets `conflict` and re-reads
// the row.
//
// The decision log is append-only. A ship's history is the thing a builder will dispute
// months later, so nothing here updates or deletes a decision row.

const SHIPS = "hannes_ships";
const JOURNAL = "hannes_ship_journal";
const EVIDENCE = "hannes_ship_evidence";
const DECISIONS = "hannes_ship_decisions";

export type ShipOp = "ok" | "not_found" | "conflict" | "denied" | "disabled" | "invalid";

function enabled(): boolean {
  return dbEnabled();
}

/** `S-0001`, zero-padded. Text ids sort correctly at four digits and read well in Slack. */
export function formatShipId(n: number): string {
  return `S-${String(n).padStart(4, "0")}`;
}

export function parseShipId(raw: string): string | null {
  const m = /^(?:S-?)?(\d{1,6})$/i.exec((raw ?? "").trim());
  if (!m) return null;
  // Zero is refused, not padded: `nextShipNumber` starts at 1, so `S-0000` is an id that can never
  // exist. Accepting it means a typo ("ship-0") comes back as "S-0000 not found", which reads like a
  // database problem, instead of "that is not a ship number".
  const n = Number(m[1]);
  if (!Number.isInteger(n) || n < 1) return null;
  return formatShipId(n);
}

/**
 * The next ship number. `max(id)` on text is lexicographic, which is right here only
 * because every id has the same width and prefix; a fifth digit would break it, so the
 * cast to bigint is explicit rather than hoped for.
 */
async function nextShipNumber(): Promise<number> {
  const res = await sql.unsafe(`select coalesce(max((split_part(id, '-', 2))::bigint), 0) + 1 AS n from hannes_ships`);
  const row = (res as unknown as { n: string | number }[])[0];
  return Number(row?.n ?? 1);
}

export interface NewShip {
  authorSlackId: string;
  values: Partial<ShipRow>;
}

/**
 * Create or reopen a draft. `/hannes-ship` on an existing draft or sent_back ship reuses
 * the row (§6.5), and the partial unique index means one open draft per builder is
 * enforced by Postgres rather than by a check-then-insert race.
 */
export async function upsertDraft(input: NewShip): Promise<{ op: ShipOp; row?: ShipRow; id?: string }> {
  if (!enabled()) return { op: "disabled" };
  const existing = await findOpenDraft(input.authorSlackId);
  if (existing) {
    const { data } = await db().from(SHIPS).update({ ...input.values, updated_at: new Date().toISOString() }).eq("id", existing.id).select().single();
    return { op: "ok", row: (data as ShipRow) ?? existing };
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    const id = formatShipId(await nextShipNumber());
    const insert = {
      id,
      author_slack_id: input.authorSlackId,
      status: "draft" as ShipStatus,
      channel_id: runtime.shipsChannel,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      ...input.values,
    };
    const res = await db().from(SHIPS).insert(insert).select().single();
    if (res.data) return { op: "ok", row: res.data as ShipRow };
    // Unique violation on (author) partial index = someone else created a draft first.
    const conflict = await findOpenDraft(input.authorSlackId);
    if (conflict) return { op: "ok", row: conflict };
  }
  return { op: "invalid" };
}

export async function findOpenDraft(authorSlackId: string): Promise<ShipRow | null> {
  if (!enabled()) return null;
  const { data } = await db()
    .from(SHIPS)
    .select("*")
    .eq("author_slack_id", authorSlackId)
    .in("status", ["draft", "sent_back"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as ShipRow) ?? null;
}

export async function getShip(id: string): Promise<ShipRow | null> {
  if (!enabled()) return null;
  const { data } = await db().from(SHIPS).select("*").eq("id", id).maybeSingle();
  return (data as ShipRow) ?? null;
}

export async function listShips(opts: { author?: string; status?: ShipStatus; limit?: number } = {}): Promise<ShipRow[]> {
  if (!enabled()) return [];
  let q = db().from(SHIPS).select("*").order("created_at", { ascending: false }).limit(opts.limit ?? 20);
  if (opts.author) q = q.eq("author_slack_id", opts.author);
  if (opts.status) q = q.eq("status", opts.status);
  const { data } = await q;
  return (data as ShipRow[]) ?? [];
}

/** The most recent accepted ship by this builder, for the resubmission warning. */
export async function lastAcceptedShip(authorSlackId: string): Promise<ShipRow | null> {
  if (!enabled()) return null;
  const { data } = await db()
    .from(SHIPS)
    .select("*")
    .eq("author_slack_id", authorSlackId)
    .eq("status", "accepted")
    .order("decided_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as ShipRow) ?? null;
}

/**
 * Conditional transition: `from` is in the WHERE, so only one concurrent caller wins.
 * Returns `conflict` when the row moved underneath us and `not_found` when it doesn't
 * exist, which is how the callers produce the right ephemeral message.
 */
export async function transition(
  id: string,
  from: ShipStatus | ShipStatus[],
  to: ShipStatus,
  extra: Record<string, unknown> = {},
  actor?: { slackId: string; decision?: DecisionKind; reason?: string | null; approvedHours?: number | null; dimensions?: string[] },
): Promise<{ op: ShipOp; row?: ShipRow }> {
  if (!enabled()) return { op: "disabled" };
  const fromList = Array.isArray(from) ? from : [from];
  const patch = { status: to, updated_at: new Date().toISOString(), ...extra };
  const scoped = db().from(SHIPS).update(patch).eq("id", id);
  const q = fromList.length === 1 ? scoped.eq("status", fromList[0]) : scoped.in("status", fromList);

  const res = await q.select();
  const won = ((res.data as ShipRow[] | null) ?? []).filter(Boolean);
  if (!won.length) {
    // Either the row is gone or someone else moved it first. Re-read to tell which, so
    // the caller can say the true thing to the person who clicked.
    const row = await getShip(id);
    return { op: row ? "conflict" : "not_found", row: row ?? undefined };
  }
  const row = won[0];
  if (actor?.decision) {
    await recordDecision(id, actor.slackId, actor.decision, actor.reason ?? null, actor.approvedHours ?? null, actor.dimensions ?? []);
  }
  void audit({ action: `ships.${to}`, slackId: actor?.slackId ?? null, target: id, result: "ok" }, isAdmin(actor?.slackId ?? null));
  return { op: "ok", row };
}

/**
 * Append a decision. Never updated, never deleted.
 *
 * `send_back` requires a reason of at least MIN_SEND_BACK_REASON characters and `accept`
 * requires an approved-hours figure; both are also CHECK constraints in
 * `0006_hannes_ships.sql`, so a caller that skips the code-level validation still cannot
 * write a meaningless record.
 */
export async function recordDecision(
  shipId: string,
  actorSlackId: string,
  decision: DecisionKind,
  reason: string | null,
  approvedHours: number | null,
  dimensions: string[],
): Promise<void> {
  if (!enabled()) return;
  try {
    await db()
      .from(DECISIONS)
      .insert({
        ship_id: shipId,
        actor_slack_id: actorSlackId,
        decision,
        reason,
        approved_hours: approvedHours,
        dimensions: dimensions.slice(0, 4),
      });
  } catch (e) {
    console.error("[ships] decision write failed:", (e as Error).message);
  }
}

export async function listDecisions(shipId: string): Promise<DecisionRow[]> {
  if (!enabled()) return [];
  const { data } = await db().from(DECISIONS).select("*").eq("ship_id", shipId).order("created_at", { ascending: true });
  return (data as DecisionRow[]) ?? [];
}

// ─── journal and evidence ───────────────────────────────────────────────────

export async function addJournal(shipId: string, authorSlackId: string, body: string, hoursClaimed: number | null): Promise<ShipOp> {
  if (!enabled()) return "disabled";
  const res = await db().from(JOURNAL).insert({ ship_id: shipId, author_slack_id: authorSlackId, body: body.slice(0, 2000), hours_claimed: hoursClaimed }).select();
  return res.data ? "ok" : "invalid";
}

export async function listJournal(shipId: string): Promise<JournalRow[]> {
  if (!enabled()) return [];
  const { data } = await db().from(JOURNAL).select("*").eq("ship_id", shipId).order("created_at", { ascending: true }).limit(200);
  return (data as JournalRow[]) ?? [];
}

export async function countJournal(shipId: string): Promise<number> {
  if (!enabled()) return 0;
  const { count } = await db().from(JOURNAL).select("id", { count: "exact", head: true }).eq("ship_id", shipId);
  return Number(count ?? 0);
}

export async function addEvidence(shipId: string, authorSlackId: string, url: string, label: string): Promise<ShipOp> {
  if (!enabled()) return "disabled";
  const res = await db()
    .from(EVIDENCE)
    .insert({ ship_id: shipId, author_slack_id: authorSlackId, url: url.slice(0, 500), label: label.slice(0, 120) })
    .select();
  return res.data ? "ok" : "invalid";
}

export async function listEvidence(shipId: string): Promise<EvidenceRow[]> {
  if (!enabled()) return [];
  const { data } = await db().from(EVIDENCE).select("*").eq("ship_id", shipId).order("id", { ascending: true }).limit(20);
  return (data as EvidenceRow[]) ?? [];
}

/** Coerce the numeric columns: postgres.js can hand back NUMERIC as a string. */
export function shipNumbers(row: ShipRow): { claimed: number; approved: number | null } {
  return {
    claimed: Number(row.claimed_hours ?? 0),
    approved: row.approved_hours === null || row.approved_hours === undefined ? null : Number(row.approved_hours),
  };
}

export function cardTs(row: ShipRow): string | null {
  return tsStr(row.card_ts);
}
