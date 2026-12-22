// The help desk's tables (Ticket and TicketMessage), read and written by the bot. The reviewer dashboard reads the same rows.
// The rules match the site's (apps/landing/lib/platform/bot/tickets.ts): text at most 4000 characters with an ellipsis, a title
// collapsed and cut to 100, a status change needs an actor and is audited in the same transaction, close sets closedAt and closedBy and
// reopen clears both, and only person and helper messages move lastMessageAt.
// API: ticketStore(db, now) -> the ticket methods of SiteClient.
import { SiteError, type SiteClient, type TicketRow, type TicketStats, type TicketStatus } from "../types";
import { writeAudit } from "./audit";
import type { Db, Row } from "./db";
import { clipWithEllipsis, iso, isoParam, newId } from "./sql";
import { questionWords as tokens } from "./qa";

export const TICKET_TEXT_MAX = 4000;
export const TITLE_MAX = 100;
const SIMILAR_MIN = 0.5;
const SIMILAR_WINDOW = 60;
const OPEN_LIST_MAX = 500;

const TICKET_COLUMNS = `"id", "channelId", "messageTs", "authorSlackId", "authorPersonId", "title", "text", "status", "claimedBy", "closedBy",
  "keepOpen", ${iso(`"lastMessageAt"`)} AS "lastMessageAt", ${iso(`"createdAt"`)} AS "createdAt"`;

type TicketRecord = Row & {
  id: string; channelId: string; messageTs: string; authorSlackId: string; authorPersonId: string | null; title: string | null; text: string;
  status: string; claimedBy: string | null; closedBy: string | null; keepOpen: boolean; lastMessageAt: string; createdAt: string;
};

function toRow(r: TicketRecord): TicketRow {
  return {
    id: r.id,
    channelId: r.channelId,
    messageTs: r.messageTs,
    authorSlackId: r.authorSlackId,
    title: r.title,
    text: r.text,
    status: r.status === "closed" ? "closed" : "open",
    claimedBy: r.claimedBy,
    closedBy: r.closedBy,
    keepOpen: Boolean(r.keepOpen),
    lastMessageAt: r.lastMessageAt,
    createdAt: r.createdAt,
  };
}

export function clipTitle(raw: string): string | null {
  const title = raw.replace(/\s+/g, " ").trim();
  return title === "" ? null : clipWithEllipsis(title, TITLE_MAX);
}

function statusChange(current: string, next: TicketStatus): "close" | "reopen" | "none" {
  const was: TicketStatus = current === "closed" ? "closed" : "open";
  if (was === next) return "none";
  return next === "closed" ? "close" : "reopen";
}

// Shared words over the smaller word set; fewer than two shared words scores 0 (the site's similarity()).
export function similarity(query: string, text: string): number {
  const left = new Set(tokens(query));
  const right = new Set(tokens(text));
  let shared = 0;
  for (const word of left) if (right.has(word)) shared++;
  if (shared < 2) return 0;
  return shared / Math.min(left.size, right.size);
}

// The reviewer page link for a ticket. The desk links a similar ticket's Slack thread instead, which the asker can open.
export function ticketUrl(id: string): string {
  return `/reviewer/tickets?t=${encodeURIComponent(id)}`;
}

type TicketPatch = Parameters<SiteClient["updateTicket"]>[1];

// The SET clauses and their parameters for one update ($1 is the id). Close sets closedAt and closedBy; reopen clears both.
function ticketChanges(id: string, patch: TicketPatch, change: "close" | "reopen" | "none", at: Date): { sets: string[]; params: unknown[] } {
  const sets: string[] = [];
  const params: unknown[] = [id];
  const set = (column: string, value: unknown, cast = "") => {
    params.push(value);
    sets.push(`"${column}" = $${params.length}${cast}`);
  };
  if (patch.title !== undefined) set("title", patch.title === null ? null : clipTitle(patch.title));
  if (patch.claimedBy !== undefined) set("claimedBy", patch.claimedBy);
  if (patch.keepOpen !== undefined) set("keepOpen", patch.keepOpen);
  if (change === "none") return { sets, params };
  const closing = change === "close";
  set("status", closing ? "closed" : "open");
  set("closedAt", closing ? isoParam(at) : null, "::timestamp");
  set("closedBy", closing ? patch.closedBy ?? null : null);
  return { sets, params };
}

// A status change needs a closer to close and an actor either way.
function checkChange(patch: TicketPatch, change: "close" | "reopen" | "none"): string | null {
  if (change === "close" && !patch.closedBy) throw new SiteError("invalid_request", 400);
  const actor = patch.actorSlackId ?? patch.closedBy ?? null;
  if (change !== "none" && !actor) throw new SiteError("invalid_request", 400);
  return actor;
}

// A status change is audited in the same transaction as the change.
function auditStatusChange(tx: Db, id: string, change: "close" | "reopen", actor: string, at: Date): Promise<void> {
  const closing = change === "close";
  return writeAudit(tx, {
    actorId: `slack:${actor}`,
    action: closing ? "bot.ticket.close" : "bot.ticket.reopen",
    targetType: "ticket",
    targetId: id,
    reason: closing ? "Ticket closed from Slack" : "Ticket reopened from Slack",
  }, at);
}

async function byId(db: Db, id: string): Promise<TicketRecord | null> {
  const rows = await db.query<TicketRecord>(`SELECT ${TICKET_COLUMNS} FROM "Ticket" WHERE "id" = $1`, [id]);
  return rows[0] ?? null;
}

async function byMessage(db: Db, channelId: string, messageTs: string): Promise<TicketRecord | null> {
  const rows = await db.query<TicketRecord>(`SELECT ${TICKET_COLUMNS} FROM "Ticket" WHERE "channelId" = $1 AND "messageTs" = $2`, [channelId, messageTs]);
  return rows[0] ?? null;
}

// One ticket update inside its transaction: the status rules, the row change, the audit line, then the row as it now stands.
async function applyTicketUpdate(tx: Db, id: string, patch: TicketPatch, at: Date): Promise<TicketRow> {
  const current = await mustFind(tx, id);
  const change = changeOf(current, patch);
  const actor = checkChange(patch, change);
  await saveTicketChanges(tx, ticketChanges(id, patch, change, at));
  if (change !== "none" && actor) await auditStatusChange(tx, id, change, actor, at);
  return toRow(await mustFind(tx, id));
}

async function mustFind(db: Db, id: string): Promise<TicketRecord> {
  const found = await byId(db, id);
  if (!found) throw new SiteError("not_found", 404);
  return found;
}

function changeOf(current: TicketRecord, patch: TicketPatch) {
  return patch.status === undefined ? "none" : statusChange(current.status, patch.status);
}

async function saveTicketChanges(tx: Db, { sets, params }: { sets: string[]; params: unknown[] }): Promise<void> {
  if (sets.length > 0) await tx.query(`UPDATE "Ticket" SET ${sets.join(", ")} WHERE "id" = $1`, params);
}

type TicketMethods = Pick<SiteClient,
  "createTicket" | "getTicket" | "findTicketByMessage" | "updateTicket" | "addTicketMessage" | "listOpenTickets" | "similarTicket" | "ticketStats">;

export function ticketStore(db: Db, now: () => Date): TicketMethods {
  return {
    async createTicket(input) {
      const existing = await byMessage(db, input.channelId, input.messageTs);
      if (existing) return { ticket: toRow(existing), linked: existing.authorPersonId !== null };
      const people = await db.query<{ id: string }>(`SELECT "id" FROM "Person" WHERE "slackId" = $1`, [input.authorSlackId]);
      const personId = people[0]?.id ?? null;
      const at = isoParam(now());
      // Two deliveries of the same message can race: the unique key keeps one row, and both callers read it back.
      await db.query(
        `INSERT INTO "Ticket" ("id", "channelId", "messageTs", "authorSlackId", "authorPersonId", "text", "status", "lastMessageAt", "createdAt")
         VALUES ($1, $2, $3, $4, $5, $6, 'open', $7::timestamp, $7::timestamp)
         ON CONFLICT ("channelId", "messageTs") DO NOTHING`,
        [newId(), input.channelId, input.messageTs, input.authorSlackId, personId, clipWithEllipsis(input.text, TICKET_TEXT_MAX), at],
      );
      const row = await byMessage(db, input.channelId, input.messageTs);
      if (!row) throw new SiteError("store_unavailable", 503);
      return { ticket: toRow(row), linked: row.authorPersonId !== null };
    },

    async getTicket(id) {
      const row = await byId(db, id);
      return row ? toRow(row) : null;
    },

    async findTicketByMessage(channelId, messageTs) {
      const row = await byMessage(db, channelId, messageTs);
      return row ? toRow(row) : null;
    },

    updateTicket: (id, patch) => db.transaction((tx) => applyTicketUpdate(tx, id, patch, now())),

    async addTicketMessage(id, input) {
      await db.transaction(async (tx) => {
        const found = await tx.query(`SELECT "id" FROM "Ticket" WHERE "id" = $1 FOR UPDATE`, [id]);
        if (found.length === 0) throw new SiteError("not_found", 404);
        const at = isoParam(now());
        await tx.query(
          `INSERT INTO "TicketMessage" ("id", "ticketId", "slackTs", "authorKind", "authorSlackId", "text", "createdAt")
           VALUES ($1, $2, $3, $4, $5, $6, $7::timestamp)`,
          [newId(), id, input.slackTs ?? null, input.authorKind, input.authorSlackId ?? null, clipWithEllipsis(input.text, TICKET_TEXT_MAX), at],
        );
        if (input.authorKind !== "bot") await tx.query(`UPDATE "Ticket" SET "lastMessageAt" = $2::timestamp WHERE "id" = $1`, [id, at]);
      });
    },

    async listOpenTickets() {
      const rows = await db.query<TicketRecord>(
        `SELECT ${TICKET_COLUMNS} FROM "Ticket" WHERE "status" = 'open' ORDER BY "lastMessageAt" ASC LIMIT ${OPEN_LIST_MAX}`,
      );
      return rows.map(toRow);
    },

    async similarTicket(text) {
      const rows = await db.query<{ id: string; title: string | null; text: string; channelId: string; messageTs: string }>(
        `SELECT "id", "title", "text", "channelId", "messageTs" FROM "Ticket" WHERE "status" = 'closed' ORDER BY "closedAt" DESC NULLS LAST LIMIT ${SIMILAR_WINDOW}`,
      );
      let best: { id: string; title: string | null; channelId: string; messageTs: string } | null = null;
      let bestScore = 0;
      for (const row of rows) {
        const score = similarity(text, `${row.title ?? ""} ${row.text}`);
        if (score >= SIMILAR_MIN && score > bestScore) {
          best = row;
          bestScore = score;
        }
      }
      return best ? { id: best.id, title: best.title, url: ticketUrl(best.id), channelId: best.channelId, messageTs: best.messageTs } : null;
    },

    // One grouped read, so the three numbers come from the same snapshot. An unknown status is an error, not a silent gap.
    async ticketStats(): Promise<TicketStats> {
      const groups = await db.query<{ status: string; count: number | string }>(`SELECT "status", count(*)::int AS "count" FROM "Ticket" GROUP BY "status"`);
      const counts = { open: 0, closed: 0 };
      for (const group of groups) {
        if (group.status !== "open" && group.status !== "closed") throw new SiteError("stats_unavailable", 503);
        counts[group.status] += Number(group.count);
      }
      return { total: counts.open + counts.closed, open: counts.open, resolved: counts.closed, asOf: now().toISOString() };
    },
  };
}
