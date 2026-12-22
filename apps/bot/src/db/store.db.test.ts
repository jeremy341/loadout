// The bot's own tables against a real Postgres migrated by the site's Prisma migrations. Runs only when BOT_TEST_DATABASE_URL names a
// database on this machine (CI points it at the migrated test database); otherwise every test here is skipped. Each test uses fresh
// Slack ids and channels and removes what it made, so it can share a database with the site's own tests.
import { afterAll, describe, expect, test } from "bun:test";
import { SiteError, type JobRow, type SiteClient } from "../types";
import { createPostgres, type Db } from "./db";
import { MEMORY_FACTS_MAX } from "./memory";
import { createDbSite, type PlatformViews } from "./store";

const URL_TEXT = process.env.BOT_TEST_DATABASE_URL ?? "";
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
const usable = (() => {
  try {
    return URL_TEXT !== "" && LOOPBACK.has(new URL(URL_TEXT).hostname);
  } catch {
    return false;
  }
})();

const NOW = new Date("2026-12-21T12:00:00.000Z");
const platform: PlatformViews = {
  person: async () => ({ linked: false }),
  lastShip: async () => null,
  approvedShips: async () => [],
  outbox: async () => [],
  ackOutbox: async () => undefined,
  failOutbox: async () => undefined,
  fulfillerAlert: async () => ({ fulfiller: false, on: false }),
  setFulfillerAlert: async () => ({ on: false }),
};

const randomTail = () => Array.from({ length: 10 }, () => "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"[Math.floor(Math.random() * 36)]).join("");
const person = () => `U${randomTail()}`;
const channel = () => `C${randomTail()}`;
const ts = (n: number) => `1700000000.${String(n).padStart(6, "0")}`;

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (err) {
    if (err instanceof SiteError) return `${err.code}/${err.status}`;
    throw err;
  }
  return "no-error";
}

describe.skipIf(!usable)("the bot's own tables (Postgres)", () => {
  const db: Db = usable ? createPostgres(URL_TEXT, { max: 2 }) : (null as unknown as Db);
  const ADMIN = person();
  let clock = NOW;
  const site: SiteClient = usable ? createDbSite({ db, platform, admins: [ADMIN], now: () => clock }) : (null as unknown as SiteClient);
  const cleanups: (() => Promise<unknown>)[] = [];

  afterAll(async () => {
    for (const cleanup of cleanups.reverse()) await cleanup().catch(() => undefined);
    await db?.close();
  });

  test("a ticket is made once per message, keeps the site's limits, and its status changes are audited", async () => {
    const help = channel();
    cleanups.push(() => db.query(`DELETE FROM "Ticket" WHERE "channelId" = $1`, [help]));
    const author = person();
    const first = await site.createTicket({ channelId: help, messageTs: ts(1), authorSlackId: author, text: "x".repeat(4100) });
    const again = await site.createTicket({ channelId: help, messageTs: ts(1), authorSlackId: author, text: "other" });
    expect(again.ticket.id).toBe(first.ticket.id);
    expect(first.linked).toBe(false);
    expect(Array.from(first.ticket.text)).toHaveLength(4000);
    expect(first.ticket.text.endsWith("…")).toBe(true);
    expect(first.ticket.createdAt).toBe(NOW.toISOString());
    expect(await site.findTicketByMessage(help, ts(1))).toEqual(first.ticket);

    expect(await codeOf(site.updateTicket(first.ticket.id, { status: "closed" }))).toBe("invalid_request/400");
    expect(await codeOf(site.updateTicket("missing-ticket", { title: "x" }))).toBe("not_found/404");
    const titled = await site.updateTicket(first.ticket.id, { title: "  Login   broken  " });
    expect(titled.title).toBe("Login broken");
    const closed = await site.updateTicket(first.ticket.id, { status: "closed", closedBy: ADMIN });
    expect([closed.status, closed.closedBy]).toEqual(["closed", ADMIN]);
    const audits = await db.query<{ action: string }>(`SELECT "action" FROM "AuditEvent" WHERE "targetId" = $1 ORDER BY "createdAt"`, [first.ticket.id]);
    expect(audits.map((a) => a.action)).toEqual(["bot.ticket.close"]);
    const reopened = await site.updateTicket(first.ticket.id, { status: "open", actorSlackId: ADMIN });
    expect([reopened.status, reopened.closedBy]).toEqual(["open", null]);
    cleanups.push(() => db.query(`DELETE FROM "AuditEvent" WHERE "targetId" = $1`, [first.ticket.id]));

    clock = new Date(NOW.getTime() + 60_000);
    await site.addTicketMessage(first.ticket.id, { authorKind: "bot", text: "on it" });
    expect((await site.getTicket(first.ticket.id))?.lastMessageAt).toBe(NOW.toISOString());
    await site.addTicketMessage(first.ticket.id, { authorKind: "person", authorSlackId: author, slackTs: ts(2), text: "still broken" });
    expect((await site.getTicket(first.ticket.id))?.lastMessageAt).toBe(clock.toISOString());
    expect(await codeOf(site.addTicketMessage("missing-ticket", { authorKind: "person", text: "x" }))).toBe("not_found/404");
    expect((await site.listOpenTickets()).some((t) => t.id === first.ticket.id)).toBe(true);
    clock = NOW;
  });

  test("a closed ticket is found as similar only with two shared words or more, and the stats add up", async () => {
    const help = channel();
    cleanups.push(() => db.query(`DELETE FROM "Ticket" WHERE "channelId" = $1`, [help]));
    const before = await site.ticketStats();
    const made = await site.createTicket({ channelId: help, messageTs: ts(3), authorSlackId: person(), text: "zanzibar quokka flux capacitor" });
    await site.updateTicket(made.ticket.id, { status: "closed", closedBy: ADMIN });
    cleanups.push(() => db.query(`DELETE FROM "AuditEvent" WHERE "targetId" = $1`, [made.ticket.id]));
    expect((await site.similarTicket("my zanzibar quokka is stuck"))?.id).toBe(made.ticket.id);
    expect(await site.similarTicket("zanzibar")).not.toEqual(expect.objectContaining({ id: made.ticket.id }));
    const after = await site.ticketStats();
    expect(after.total - before.total).toBe(1);
    expect(after.resolved - before.resolved).toBe(1);
    expect(after.total).toBe(after.open + after.resolved);
  });

  test("only an admin on the bot's list changes helpers, and each change is audited", async () => {
    const helper = person();
    cleanups.push(() => db.query(`DELETE FROM "BotHelper" WHERE "slackId" = $1`, [helper]));
    cleanups.push(() => db.query(`DELETE FROM "AuditEvent" WHERE "targetId" = $1`, [helper]));
    expect(await codeOf(site.addHelper(person(), helper))).toBe("forbidden/403");
    const noAdmins = createDbSite({ db, platform, admins: [], now: () => NOW });
    expect(await codeOf(noAdmins.addHelper(ADMIN, helper))).toBe("admin_list_not_configured/503");
    await site.addHelper(ADMIN, helper);
    await site.addHelper(ADMIN, helper);
    expect((await site.listHelpers()).filter((id) => id === helper)).toHaveLength(1);
    await site.removeHelper(ADMIN, helper);
    expect(await site.listHelpers()).not.toContain(helper);
    const audits = await db.query<{ action: string }>(`SELECT "action" FROM "AuditEvent" WHERE "targetId" = $1 ORDER BY "createdAt", "action"`, [helper]);
    expect(audits.map((a) => a.action).sort()).toEqual(["bot.helper.add", "bot.helper.add", "bot.helper.remove"]);
  });

  test("jobs keep their payload, respect the per-person limits and the 24-hour window, and finish once", async () => {
    const owner = person();
    cleanups.push(() => db.query(`DELETE FROM "BotJob" WHERE "ownerSlackId" = $1`, [owner]));
    const runAt = new Date(NOW.getTime() + 60_000).toISOString();
    const made: JobRow[] = [];
    for (let i = 0; i < 5; i++) made.push(await site.createJob({ kind: "countdown", ownerSlackId: owner, runAt, payload: { label: `c${i}`, n: i } }));
    expect(made[0]?.payload).toEqual({ label: "c0", n: 0 });
    expect(made[0]?.runAt).toBe(runAt);
    expect(await codeOf(site.createJob({ kind: "countdown", ownerSlackId: owner, runAt, payload: {} }))).toBe("limit/409");
    expect(await codeOf(site.createJob({ kind: "reminder", ownerSlackId: owner, runAt: new Date(NOW.getTime() + 2 * 86_400_000).toISOString(), payload: {} }))).toBe("invalid_request/400");
    expect(await site.countJobs(owner, "countdown")).toBe(5);
    await site.finishJob(made[0]!.id);
    await site.finishJob(made[0]!.id);
    expect(await site.countJobs(owner, "countdown")).toBe(4);
    expect((await site.listJobs()).some((job) => job.id === made[0]!.id)).toBe(false);
    expect(await codeOf(site.finishJob("missing-job"))).toBe("not_found/404");
  });

  test("the answer cache stores under the scrubbed question, finds close wording, and counts hits", async () => {
    const word = `qx${randomTail().toLowerCase()}`;
    const question = `how does ${word} ore work for the hardware track`;
    cleanups.push(() => db.query(`DELETE FROM "BotQaCache" WHERE "question" LIKE $1`, [`%${word}%`]));
    await site.qaPut({ question, answer: "Ore is earned by shipping.", links: ["/docs/progress"] });
    const exact = await site.qaGet(question.toUpperCase());
    expect(exact).toMatchObject({ answer: "Ore is earned by shipping.", links: ["/docs/progress"], hits: 1 });
    expect((await site.qaGet(`how does ${word} ore work for the hardware track?`))?.hits).toBe(2);
    expect(await site.qaGet(`how does ${word} ore work for the compute track`)).toBeNull();
    expect(await codeOf(site.qaPut({ question, answer: "x", links: ["https://evil.example"] }))).toBe("invalid_request/400");
  });

  test("community facts are admin-only, capped at 50 under one lock, and audited by id", async () => {
    const mine: string[] = [];
    cleanups.push(() => db.query(`DELETE FROM "BotFact" WHERE "id" = ANY(ARRAY(SELECT jsonb_array_elements_text($1::text::jsonb)))`, [JSON.stringify(mine)]));
    expect(await codeOf(site.addServerFact(person(), "The help channel is busy on weekends."))).toBe("forbidden/403");
    const existing = (await site.listServerFacts()).length;
    for (let i = existing; i < 50; i++) mine.push((await site.addServerFact(ADMIN, `Community fact ${i}`)).id);
    expect(await codeOf(site.addServerFact(ADMIN, "One too many."))).toBe("facts_full/409");
    if (mine.length > 0) {
      await site.removeServerFact(ADMIN, mine[0]!);
      expect(await codeOf(site.removeServerFact(ADMIN, mine[0]!))).toBe("not_found/404");
    }
    cleanups.push(() => db.query(`DELETE FROM "AuditEvent" WHERE "targetId" = ANY(ARRAY(SELECT jsonb_array_elements_text($1::text::jsonb)))`, [JSON.stringify(mine)]));
  });

  test("a communication style replaces the last one, keeps at most three words, and goes with memory off", async () => {
    const who = person();
    cleanups.push(() => db.query(`DELETE FROM "BotMemoryFact" WHERE "slackId" = $1`, [who]));
    cleanups.push(() => db.query(`DELETE FROM "BotMemoryConsent" WHERE "slackId" = $1`, [who]));
    await site.rememberFacts(who, [{ text: "Building a synth in Rust", sourceTs: ts(1) }]);
    expect(await site.rememberTraits(who, ["chatty", "Blunt"], ts(2))).toEqual({ stored: 2 });
    expect(await site.rememberTraits(who, ["curious", "playful", "witty", "chill"], ts(3))).toEqual({ stored: 3 });
    const texts = (await site.memory(who, who)).facts.map((f) => f.text).sort();
    expect(texts).toEqual(["Building a synth in Rust", "Communication style: curious", "Communication style: playful", "Communication style: witty"]);
    await site.setMemoryConsent(who, false);
    expect(await site.rememberTraits(who, ["chatty"], ts(4))).toEqual({ stored: 0 });
    expect((await site.memory(who, who)).facts).toEqual([]);
  });

  test("memory learns until the person turns it off, scrubs and caps what it keeps, and audits someone else's read", async () => {
    const who = person();
    const viewer = person();
    cleanups.push(() => db.query(`DELETE FROM "BotMemoryFact" WHERE "slackId" = $1`, [who]));
    cleanups.push(() => db.query(`DELETE FROM "BotMemoryConsent" WHERE "slackId" = $1`, [who]));
    cleanups.push(() => db.query(`DELETE FROM "AuditEvent" WHERE "targetId" = $1`, [who]));
    expect((await site.memory(who, who)).optedIn).toBe(true);
    expect(await site.rememberFacts(who, [{ text: "Building a synth in Rust", sourceTs: ts(1) }, { text: "  ", sourceTs: ts(1) }])).toEqual({ stored: 1 });
    await site.rememberFacts(who, [{ text: "building a synth in rust", sourceTs: ts(2) }]);
    const scrubbed = await site.rememberFacts(who, [{ text: "Mail sam@example.com about the synth", sourceTs: ts(3) }]);
    expect(scrubbed.stored).toBe(1);
    const view = await site.memory(who, who);
    expect(view.facts).toHaveLength(2);
    expect(view.facts.map((f) => f.text).join(" ")).not.toContain("sam@example.com");

    expect(await codeOf(site.memory(who, viewer))).toBe("invalid_request/400");
    await site.memory(who, viewer, "Checking a report about the bot");
    const audits = await db.query<{ action: string; actorId: string }>(`SELECT "action", "actorId" FROM "AuditEvent" WHERE "targetId" = $1`, [who]);
    expect(audits).toEqual([{ action: "bot.memory.view", actorId: `slack:${viewer}` }]);

    await site.rememberFacts(who, Array.from({ length: MEMORY_FACTS_MAX + 5 }, (_, i) => ({ text: `Likes project idea ${"abcdefghijklmnopqrstuvwxyz"[i % 26]}${"abcdefghijklmnopqrstuvwxyz"[Math.floor(i / 26)]}`, sourceTs: ts(10) })));
    expect((await site.memory(who, who)).facts).toHaveLength(MEMORY_FACTS_MAX);

    const one = (await site.memory(who, who)).facts[0]!;
    expect(await site.forgetMemory(who, one.id)).toEqual({ removed: 1 });
    await site.setMemoryConsent(who, false);
    expect(await site.memory(who, who)).toEqual({ optedIn: false, facts: [] });
    expect(await site.rememberFacts(who, [{ text: "Plays chess", sourceTs: ts(20) }])).toEqual({ stored: 0 });
    await site.setMemoryConsent(who, true);
    expect(await site.rememberFacts(who, [{ text: "Plays chess", sourceTs: ts(21) }])).toEqual({ stored: 1 });
    expect(await site.forgetMemory(who)).toEqual({ removed: 1 });
  });

  test("tone notes and opt-outs, and a channel's daily summaries", async () => {
    const opted = person();
    const room = channel();
    cleanups.push(() => db.query(`DELETE FROM "BotStyleOptOut" WHERE "slackId" = $1`, [opted]));
    cleanups.push(() => db.query(`DELETE FROM "BotChannelSummary" WHERE "channelId" = $1`, [room]));
    cleanups.push(() => db.query(`DELETE FROM "AuditEvent" WHERE "targetId" = $1`, [room]));

    await site.setStyle("  short, lowercase, lots of questions  ");
    expect(await site.style()).toEqual({ notes: "short, lowercase, lots of questions", updatedAt: NOW.toISOString() });
    expect(await codeOf(site.clearStyle(person()))).toBe("forbidden/403");
    expect(await codeOf(site.setStyle(""))).toBe("invalid_request/400");

    await site.setStyleOptOut(opted, true);
    await site.setStyleOptOut(opted, true);
    expect((await site.styleOptOuts()).filter((id) => id === opted)).toHaveLength(1);
    await site.setStyleOptOut(opted, false);
    expect(await site.styleOptOuts()).not.toContain(opted);

    expect(await site.summary(room, "2026-12-20")).toBeNull();
    await site.putSummary(room, "2026-12-20", ["People shipped two synths."]);
    await site.putSummary(room, "2026-12-20", ["People shipped three synths.", "A poll ran."]);
    expect(await site.summary(room, "2026-12-20")).toEqual({ bullets: ["People shipped three synths.", "A poll ran."], createdAt: NOW.toISOString() });
    await site.putSummary(room, "2026-12-19", ["Quiet day."]);
    expect(await codeOf(site.putSummary(room, "2026-02-31", ["x"]))).toBe("invalid_request/400");
    expect(await codeOf(site.deleteSummaries(person(), room))).toBe("forbidden/403");
    expect(await site.deleteSummaries(ADMIN, room, "2026-12-19")).toEqual({ removed: 1 });
    expect(await site.deleteSummaries(ADMIN, room)).toEqual({ removed: 1 });
  });

  test("an audit line from the bot keeps the site's shape and never holds message text", async () => {
    const target = person();
    cleanups.push(() => db.query(`DELETE FROM "AuditEvent" WHERE "targetId" = $1`, [target]));
    await site.recordAudit({ actorSlackId: ADMIN, actorKind: "staff", action: "memory_purged", targetSlackId: target, result: "denied", reason: "not_admin" });
    const rows = await db.query<{ action: string; targetType: string; reason: string; after: string }>(
      `SELECT "action", "targetType", "reason", "after"::text AS "after" FROM "AuditEvent" WHERE "targetId" = $1`, [target]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ action: "bot.audit.memory_purged", targetType: "slack_user", reason: "not_admin" });
    expect(JSON.parse(rows[0]!.after)).toEqual({ actorKind: "staff", result: "denied" });
  });
});
