// My desk reads only the viewer's own claims, sent-back ships and pay, keeps to their queue, and hides a median of under three
// ships. Run with DATABASE_URL exported.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `mydesk-${Date.now().toString(36)}`;
// A year of its own, so no other test's ships fall in the median's window.
const NOW = new Date("2046-03-20T12:00:00Z");
const ago = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);

const { db } = await import("./db");
const { loadMyDesk, kindsFor, waitingSince } = await import("./my-desk");

test("an update waits from its own ship, everything else from the first", () => {
  const first = new Date("2046-01-01T00:00:00Z");
  const latest = new Date("2046-02-01T00:00:00Z");
  expect(waitingSince({ isUpdate: false, submittedAt: latest, firstShippedAt: first })).toBe(first);
  expect(waitingSince({ isUpdate: true, submittedAt: latest, firstShippedAt: first })).toBe(latest);
});

test("a one-queue reviewer has one queue", () => {
  expect(kindsFor("hardware")).toEqual(["hardware"]);
  expect(kindsFor("both")).toEqual(["software", "hardware"]);
});

describe.skipIf(!HAS_DB)("my desk", () => {
  const people: string[] = [];
  const projects: string[] = [];
  let me = "";
  let other = "";
  let builder = "";

  async function person(name: string): Promise<string> {
    const row = await db().person.create({ data: { email: `${RUN}-${name}@example.test`, displayName: `${RUN}-${name}` }, select: { id: true } });
    people.push(row.id);
    return row.id;
  }
  async function ship(title: string, data: Record<string, unknown> = {}) {
    const row = await db().project.create({ data: { ownerId: builder, title: `${RUN} ${title}`, track: "Tools", status: "submitted", submittedAt: ago(10), firstShippedAt: ago(10), ...data }, select: { id: true, seq: true } });
    projects.push(row.id);
    return row;
  }
  const verdict = (projectId: string, actorId: string, value: string, at: Date) =>
    db().auditEvent.create({ data: { actorId, action: "review.verdict", targetType: "project", targetId: projectId, reason: "test", after: { verdict: value }, createdAt: at } });
  const titles = (rows: { title: string }[]) => rows.map((row) => row.title.replace(`${RUN} `, ""));
  const viewer = () => ({ personId: me, isOwner: false, canSecondPass: false, reviewQueues: "software" as const });

  beforeAll(async () => {
    me = await person("me");
    other = await person("other");
    builder = await person("builder");
    await ship("claimed", { status: "in-review", claimedBy: me, claimedAt: ago(0.1), claimHeartbeatAt: ago(0.1) });
    await ship("lapsed claim", { status: "in-review", claimedBy: me, claimedAt: ago(9), claimHeartbeatAt: ago(9) });
    await ship("held", { heldAt: ago(2), heldBy: me, holdReason: "test" });
    await ship("theirs", { heldAt: ago(2), heldBy: other, holdReason: "test" });
    await ship("hardware held", { track: "Hardware", heldAt: ago(2), heldBy: me, holdReason: "test" });
    const back = await ship("back", { assignedTo: me, reshippedAt: ago(5), submittedAt: ago(5), firstShippedAt: ago(5) });
    await verdict(back.id, me, "needs_changes", ago(100));
    const lapsed = await ship("back lapsed", { assignedTo: me, reshippedAt: ago(90), submittedAt: ago(90), firstShippedAt: ago(200) });
    await verdict(lapsed.id, me, "needs_changes", ago(150));
    const notMine = await ship("sent back by another", { assignedTo: other, reshippedAt: ago(5), firstShippedAt: ago(999) });
    await verdict(notMine.id, other, "needs_changes", ago(100));
    await ship("own", { ownerId: me, firstShippedAt: ago(900) });
    await db().reviewPayout.createMany({
      data: [
        { reviewerId: me, kind: "first_pass", amountOre: 3, status: "pending" },
        { reviewerId: me, kind: "first_pass", amountOre: 5, status: "paid" },
        { reviewerId: me, kind: "first_pass", amountOre: 100, status: "cancelled" },
        { reviewerId: other, kind: "first_pass", amountOre: 50, status: "paid" },
      ],
    });
  });

  afterAll(async () => {
    await db().auditEvent.deleteMany({ where: { targetId: { in: projects } } });
    await db().reviewPayout.deleteMany({ where: { reviewerId: { in: people } } });
    await db().project.deleteMany({ where: { id: { in: projects } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("lists my own live claims and holds, in my queue only", async () => {
    const desk = await loadMyDesk(viewer(), NOW);
    expect(titles(desk.mine).sort()).toEqual(["claimed", "held"]);
    expect(desk.pay).toEqual({ pendingOre: 3, paidOre: 5 });
  });

  test("lists what I sent back and was shipped again, and whether it is still held for me", async () => {
    const { resubmitted } = await loadMyDesk(viewer(), NOW);
    expect(titles(resubmitted)).toEqual(["back lapsed", "back"]);
    expect(resubmitted.map((row) => row.heldForYouUntil?.getTime() ?? null)).toEqual([null, ago(5).getTime() + 72 * 3_600_000]);
  });

  test("the oldest ship skips my own, held ones and another reviewer's reservation", async () => {
    // Every other test's waiting ships are in this database too, so only the ordering against these is checked.
    const { oldest } = await loadMyDesk(viewer(), NOW);
    expect(oldest.map((row) => row.queue)).toEqual(["software"]);
    expect(titles(oldest)).not.toContain("own");
    expect(titles(oldest)).not.toContain("sent back by another");
    expect(titles(oldest)).not.toContain("held");
  });

  test("the team median needs three answered ships", async () => {
    expect((await loadMyDesk(viewer(), NOW)).medianWaitHours).toBeNull();
    for (const [name, hours] of [["a", 2], ["b", 4], ["c", 9]] as const) {
      const row = await ship(`answered ${name}`, { status: "approved", submittedAt: ago(48) });
      await verdict(row.id, other, "approved", ago(48 - hours));
    }
    expect((await loadMyDesk(viewer(), NOW)).medianWaitHours).toBe(4);
  });
});
