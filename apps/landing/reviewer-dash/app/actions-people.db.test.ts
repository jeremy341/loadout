// Removing desk roles from someone who still holds an order, against a real database. Run with DATABASE_URL exported and --isolate.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import * as realGuard from "../lib/guard";
import * as realNavigation from "next/navigation";
import type { AdminAccess } from "../lib/roles";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `lead${Date.now().toString(36)}`;
const real = { guard: { ...realGuard }, navigation: { ...realNavigation } };
let ownerId = "";
const redirects: string[] = [];

mock.module("../lib/guard", () => ({
  ...real.guard,
  requirePage: async () => ({ session: { slackId: "owner", personId: ownerId, name: "Owner" }, isOwner: true }) as AdminAccess,
}));
mock.module("next/navigation", () => ({
  ...real.navigation,
  redirect: (url: string): never => { redirects.push(url); throw new Error(`REDIRECT ${url}`); },
}));

afterAll(() => {
  mock.module("../lib/guard", () => real.guard);
  mock.module("next/navigation", () => real.navigation);
  mock.restore();
});

const { db } = await import("@/lib/platform/db");
const actions = await import("./actions-people");

const people: string[] = [];

// A person holding these desk roles, with one order claimed.
async function holder(name: string, roles: string[]): Promise<{ id: string; handle: string; orderId: string }> {
  const handle = `${RUN}-${name}`;
  const { id } = await db().person.create({ data: { email: `${handle}@example.test`, displayName: name, handle }, select: { id: true } });
  people.push(id);
  await db().roleGrant.createMany({ data: roles.map((role) => ({ personId: id, role })) });
  await db().fulfiller.create({ data: { personId: id, addedById: ownerId } });
  const order = await db().shopOrder.create({ data: { number: handle, personId: ownerId, totalOre: 10 } as never, select: { id: true } });
  await db().fulfillmentCommitment.create({ data: { orderId: order.id, fulfillerId: id } });
  return { id, handle, orderId: order.id };
}

const remove = async (handle: string): Promise<string | null> => {
  const data = new FormData();
  data.set("slackId", handle);
  // The action always ends in a redirect. Awaited by hand: expect().rejects stalls on database sockets on Windows.
  const ended = await actions.removeFulfilmentLead(data).then(() => "returned", (error: Error) => error.message);
  expect(ended).toStartWith("REDIRECT");
  return new URL(redirects.at(-1)!, "https://review.loadout.test").searchParams.get("error");
};
const roles = async (personId: string) => (await db().roleGrant.findMany({ where: { personId }, orderBy: { role: "asc" } })).map((row) => row.role);

describe.skipIf(!HAS_DB)("removing a fulfilment lead", () => {
  beforeAll(async () => {
    ownerId = (await db().person.create({ data: { email: `${RUN}-owner@example.test`, displayName: "Owner" }, select: { id: true } })).id;
    people.push(ownerId);
  });

  afterAll(async () => {
    await db().shopOrder.deleteMany({ where: { personId: ownerId } });
    await db().fulfiller.deleteMany({ where: { personId: { in: people } } });
    await db().auditEvent.deleteMany({ where: { actorId: ownerId } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("is refused while they hold an order only the lead role lets them open", async () => {
    const lead = await holder("only", ["fulfilment_lead"]);
    expect(await remove(lead.handle)).toBe("Take over or finish their 1 open order first.");
    expect(await roles(lead.id)).toEqual(["fulfilment_lead"]);

    await db().fulfillmentCommitment.updateMany({ where: { orderId: lead.orderId }, data: { doneAt: new Date() } });
    expect(await remove(lead.handle)).toBeNull();
    expect(await roles(lead.id)).toEqual([]);
  });

  test("goes through when they stay a fulfiller, who can still open the order", async () => {
    const lead = await holder("both", ["fulfiller", "fulfilment_lead"]);
    expect(await remove(lead.handle)).toBeNull();
    expect(await roles(lead.id)).toEqual(["fulfiller"]);
  });
});

// Undo reverses a team change, so it can take a role away just as the remove buttons do.
describe.skipIf(!HAS_DB)("undoing a team change that gave an order role", () => {
  const made: string[] = [];
  let actorId = "";

  beforeAll(async () => {
    actorId = (await db().person.create({ data: { email: `${RUN}-undo-owner@example.test`, displayName: "Owner" }, select: { id: true } })).id;
    ownerId = actorId;
    made.push(actorId);
  });

  afterAll(async () => {
    await db().shopOrder.deleteMany({ where: { personId: actorId } });
    await db().fulfiller.deleteMany({ where: { personId: { in: made } } });
    await db().auditEvent.deleteMany({ where: { actorId } });
    await db().person.deleteMany({ where: { id: { in: made } } });
  });

  async function staff(name: string, roles: string[] = []): Promise<{ id: string; handle: string }> {
    const handle = `${RUN}-undo-${name}`;
    const { id } = await db().person.create({ data: { email: `${handle}@example.test`, displayName: name, handle }, select: { id: true } });
    made.push(id);
    if (roles.length) await db().roleGrant.createMany({ data: roles.map((role) => ({ personId: id, role })) });
    await db().fulfiller.create({ data: { personId: id, addedById: actorId } });
    return { id, handle };
  }

  async function claim(person: { id: string; handle: string }): Promise<string> {
    const order = await db().shopOrder.create({ data: { number: `${person.handle}-order`, personId: actorId, totalOre: 10 } as never, select: { id: true } });
    await db().fulfillmentCommitment.create({ data: { orderId: order.id, fulfillerId: person.id } });
    return order.id;
  }

  const run = async (action: (data: FormData) => Promise<void>, fields: Record<string, string>): Promise<string | null> => {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    const ended = await action(data).then(() => "returned", (error: Error) => error.message);
    expect(ended).toStartWith("REDIRECT");
    return new URL(redirects.at(-1)!, "https://review.loadout.test").searchParams.get("error");
  };
  const lastChange = async (personId: string) => (await db().auditEvent.findFirstOrThrow({ where: { targetId: personId, action: "team.role.change" }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] })).id;

  for (const [words, add, role] of [["fulfiller", "addFulfillerAction", "fulfiller"], ["fulfilment lead", "addFulfilmentLead", "fulfilment_lead"]] as const) {
    test(`is refused for a ${words} holding an open order, and goes through once it is finished`, async () => {
      const added = await staff(role);
      expect(await run(actions[add], { slackId: added.handle })).toBeNull();
      const orderId = await claim(added);
      const change = await lastChange(added.id);

      expect(await run(actions.undoTeamChange, { id: change })).toBe("Take over or finish their 1 open order first.");
      expect(await roles(added.id)).toEqual([role]);
      expect(await db().auditEvent.count({ where: { targetId: added.id, action: "team.role.undo" } })).toBe(0);

      await db().fulfillmentCommitment.updateMany({ where: { orderId }, data: { doneAt: new Date() } });
      expect(await run(actions.undoTeamChange, { id: change })).toBeNull();
      expect(await roles(added.id)).toEqual([]);
    });
  }

  test("takes the lead role back from someone who stays a fulfiller, who can still open the order", async () => {
    const added = await staff("stays", ["fulfiller"]);
    expect(await run(actions.addFulfilmentLead, { slackId: added.handle })).toBeNull();
    await claim(added);
    expect(await run(actions.undoTeamChange, { id: await lastChange(added.id) })).toBeNull();
    expect(await roles(added.id)).toEqual(["fulfiller"]);
  });
});
