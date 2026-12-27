// Every added tool against a real database: each runs, and none returns a personal detail.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/platform/db";
import { testAccess } from "./testAccess";
import { liveSources } from "./sources";
import { registerMcpTools, toolsFor } from "./tools";
import type { McpServer } from "@modelcontextprotocol/server";
import { moreTools } from "./tools-more";

const RUN = `mcpmore${Date.now().toString(36)}`;
const SECRET_BITS = [`${RUN}@example.test`, `U0${Date.now().toString(36).toUpperCase()}`, "12 Secret Street"];
let builder = "";
let seq = 0;
let number = "";

const tools = moreTools({ confirmed: async (o) => ({ applied: false, preview: await o.preview() }), fail: (m) => new Error(m) });
const src = { now: () => Date.now() } as never;
const actor = `${RUN}-owner`;
type Handler = (args: unknown) => Promise<{ content: { text: string }[]; isError?: boolean }>;

async function serve(access: ReturnType<typeof testAccess>) {
  const handlers = new Map<string, Handler>();
  const server = { registerTool: (name: string, _meta: unknown, handler: Handler) => void handlers.set(name, handler) };
  registerMcpTools(server as unknown as McpServer, access, { sources: { ...liveSources, confirmSecret: () => "s".repeat(40) }, onCall: () => {} });
  return handlers;
}

describe.skipIf(!process.env.DATABASE_URL)("the added MCP tools", () => {
  beforeAll(async () => {
    builder = (await db().person.create({ data: { email: SECRET_BITS[0], slackId: SECRET_BITS[1], displayName: "Mo" }, select: { id: true } })).id;
    seq = (await db().project.create({ data: { ownerId: builder, title: "Grant tool", status: "submitted", track: "Tools", submittedAt: new Date() }, select: { seq: true } })).seq;
    number = `LO-${RUN.slice(-6).toUpperCase()}`;
    await db().shopOrder.create({ data: { number, personId: builder, status: "placed", totalOre: 40, shipTo: SECRET_BITS[2], note: SECRET_BITS[2] } });
    await db().ticket.create({ data: { channelId: "C1", messageTs: RUN, authorSlackId: SECRET_BITS[1], text: "help with shipping" } });
  });
  afterAll(async () => {
    await db().ticket.deleteMany({ where: { messageTs: RUN } });
    await db().shopOrder.deleteMany({ where: { personId: builder } });
    await db().project.deleteMany({ where: { ownerId: builder } });
    await db().notification.deleteMany({ where: { personId: builder } });
    await db().botOutbox.deleteMany({ where: { slackId: SECRET_BITS[1] } });
    await db().ledgerEntry.deleteMany({ where: { personId: builder } });
    await db().mcpConfirmUse.deleteMany({ where: { actorId: actor } });
    await db().auditEvent.deleteMany({ where: { OR: [{ actorId: actor }, { targetId: builder }] } });
    await db().person.deleteMany({ where: { id: builder } });
  });

  test("names are unique and every tool answers without personal details", async () => {
    expect(new Set(tools.map((t) => t.name)).size).toBe(tools.length);
    const owner = testAccess("p-owner", [], { owner: true });
    for (const tool of tools.filter((t) => t.name !== "player_slack_id")) {
      const args = tool.input.parse(
        Object.fromEntries(
          Object.entries({ number: tool.name.startsWith("order") ? number : seq, builderId: builder, who: builder, q: "ship", urls: ["http://localhost/x"], direction: "give", amount: 1, reason: "checking it", title: "Hello", body: "A short message" })
            .filter(([key]) => key in tool.input.shape),
        ),
      );
      const out = JSON.stringify(await tool.run(owner, args as never, src).catch((e) => { throw new Error(`${tool.name}: ${e.message}`); }));
      for (const secret of SECRET_BITS) expect({ tool: tool.name, leaked: out.includes(secret) }).toEqual({ tool: tool.name, leaked: false });
    }
  });

  test("player_slack_id is owner only, returns one builder's id and records the use", async () => {
    const tool = tools.find((t) => t.name === "player_slack_id")!;
    for (const role of ["reviewer", "helper", "fulfiller", "moderator", "fulfilment_lead"] as const) {
      expect(toolsFor(testAccess("p-x", [role])).map((t) => t.name)).not.toContain(tool.name);
      const refused = await serve(testAccess("p-x", [role]));
      expect(refused.has(tool.name)).toBe(false);
    }
    const out = await tool.run(testAccess(actor, [], { owner: true }), { builderId: builder } as never, src);
    expect(out).toEqual({ id: builder, name: "Mo", slack_id: SECRET_BITS[1] });
    const rows = await db().auditEvent.findMany({ where: { actorId: actor, action: "mcp.player_slack_id" } });
    expect(rows.map((r) => r.targetId)).toEqual([builder]);
    expect(JSON.stringify(rows)).not.toContain(SECRET_BITS[1]);
  });

  // The whole path: the registered handler, the confirm token and the live sources.
  for (const [name, args, changed] of [
    ["ore_adjust", { direction: "give", amount: 3 }, () => db().ledgerEntry.count({ where: { personId: builder } })],
    ["player_notify", { title: "Hello", body: "A short message" }, () => db().notification.count({ where: { personId: builder } })],
    ["player_dm", { title: "Hello", body: "A short message" }, () => db().botOutbox.count({ where: { slackId: SECRET_BITS[1] } })],
  ] as const) {
    test(`${name} previews without changing anything and applies once`, async () => {
      const handlers = await serve(testAccess(actor, [], { owner: true }));
      const input = { builderId: builder, reason: "checking it", ...args };
      const call = async (extra: Record<string, unknown> = {}) => handlers.get(name)!({ ...input, ...extra });
      const before = await changed();
      const preview = JSON.parse((await call()).content[0]!.text) as { applied: boolean; confirm_token: string };
      expect(preview.applied).toBe(false);
      expect(await changed()).toBe(before);
      const applied = await call({ confirmToken: preview.confirm_token });
      expect(applied.isError).toBeUndefined();
      expect(applied.content[0]!.text).not.toContain(SECRET_BITS[1]);
      expect(await changed()).toBe(before + 1);
      expect((await call({ confirmToken: preview.confirm_token })).isError).toBe(true);
      expect(await changed()).toBe(before + 1);
    });
  }
});
