import { describe, expect, test } from "bun:test";
import { db } from "./db";
import { approvedTrackHoursFromProjects, getEarnedShopProgress } from "./earned-shop-progress";
import { cancelOrder, placeOrder } from "./orders-data";

const emptyHours = { Tools: 0, Systems: 0, Compute: 0, Hardware: 0 };

describe("approvedTrackHoursFromProjects", () => {
  test("converts cumulative approved minutes, ignoring unknown tracks and negative data", () => {
    expect(approvedTrackHoursFromProjects([
      { track: "Tools", approvedMinutes: 90 },
      { track: "Tools", approvedMinutes: 30 },
      { track: "Hardware", approvedMinutes: 45 },
      { track: "Research", approvedMinutes: 600 },
      { track: null, approvedMinutes: 600 },
      { track: "Compute", approvedMinutes: -10 },
    ])).toEqual({ Tools: 2, Systems: 0, Compute: 0, Hardware: 0.75 });
  });

  test("sums minutes before converting so exact reward thresholds stay exact", () => {
    const projects = Array.from({ length: 23 * 60 }, () => ({ track: "Hardware", approvedMinutes: 1 }));
    expect(approvedTrackHoursFromProjects(projects).Hardware).toBe(23);
  });
});

// Never let this test write to an arbitrary developer's or production database. The caller must explicitly
// opt in with a separate URL, and it must point at loopback (for the disposable local PostgreSQL instance).
const TEST_DATABASE_URL = process.env.LOADOUT_TEST_DATABASE_URL;
function isLoopbackDatabaseUrl(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    // The Postgres client would connect to a host or hostaddr query parameter instead of the URL's own host.
    if (url.searchParams.has("host") || url.searchParams.has("hostaddr")) return false;
    return ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  } catch {
    return false;
  }
}
const useLocalDatabase = Boolean(
  TEST_DATABASE_URL &&
  process.env.DATABASE_URL === TEST_DATABASE_URL &&
  isLoopbackDatabaseUrl(TEST_DATABASE_URL),
);

describe.skipIf(!useLocalDatabase)("getEarnedShopProgress (disposable local PostgreSQL)", () => {
  test("uses only this builder's non-banned approved ledger and active requisition uses", async () => {
    const tag = `${Date.now()}-${crypto.randomUUID()}`;
    const owner = await db().person.create({
      data: { email: `earned-progress-${tag}@loadout.test`, displayName: "Progress owner" },
    });
    const other = await db().person.create({
      data: { email: `earned-progress-other-${tag}@loadout.test`, displayName: "Other builder" },
    });

    try {
      // approvedMinutes is cumulative across ships. The second row is an update currently in review;
      // its 30 minutes are already approved history, while its 12-hour journal entry is still pending.
      await db().project.create({
        data: { ownerId: owner.id, title: "Approved Tools project", track: "Tools", status: "approved", approvedMinutes: 90 },
      });
      const update = await db().project.create({
        data: { ownerId: owner.id, title: "Tools update in review", track: "Tools", status: "in-review", isUpdate: true, approvedMinutes: 30 },
      });
      await db().journalEntry.create({
        data: { projectId: update.id, authorId: owner.id, title: "Unreviewed work", body: "Still pending review", hours: 12, status: "logged" },
      });
      await db().project.create({
        data: { ownerId: owner.id, title: "Banned Compute project", track: "Compute", status: "banned", bannedAt: new Date(), approvedMinutes: 600 },
      });
      await db().project.create({
        data: { ownerId: owner.id, title: "Banned Systems project", track: "Systems", status: "banned", approvedMinutes: 480 },
      });
      await db().project.create({
        data: { ownerId: other.id, title: "Other builder Systems project", track: "Systems", status: "approved", approvedMinutes: 360 },
      });
      await db().project.create({
        data: { ownerId: owner.id, title: "Unrecognized track", track: "Research", status: "approved", approvedMinutes: 600 },
      });

      const activeOrder = await db().shopOrder.create({
        data: { personId: owner.id, number: `LO-${tag}-ACTIVE`, totalOre: 100, status: "placed" },
      });
      const cancelledOrder = await db().shopOrder.create({
        data: { personId: owner.id, number: `LO-${tag}-CANCELLED`, totalOre: 100, status: "cancelled" },
      });
      const otherOrder = await db().shopOrder.create({
        data: { personId: other.id, number: `LO-${tag}-OTHER`, totalOre: 100, status: "placed" },
      });
      await db().requisitionUse.createMany({
        data: [
          { personId: owner.id, orderId: activeOrder.id, track: "Tools" },
          { personId: owner.id, orderId: cancelledOrder.id, track: "Tools" },
          { personId: owner.id, orderId: null, track: "Hardware" },
          { personId: other.id, orderId: otherOrder.id, track: "Systems" },
        ],
      });

      const progress = await getEarnedShopProgress(owner.id);
      expect(progress.approved).toEqual({ Tools: 2, Systems: 0, Compute: 0, Hardware: 0 });
      expect(progress.approved.Tools).not.toBe(14); // logged journal hours must not leak into approved progression
      expect(progress.usedRequisitions.map(({ track }) => track).sort()).toEqual(["Hardware", "Tools"]);
    } finally {
      // Accounting rows (requisitions, orders, ledger) block a person delete, so they go first. Person deletion then cascades the
      // fixture's projects and journal.
      const ids = [owner.id, other.id];
      await db().requisitionUse.deleteMany({ where: { personId: { in: ids } } });
      await db().shopOrder.deleteMany({ where: { personId: { in: ids } } });
      await db().ledgerEntry.deleteMany({ where: { personId: { in: ids } } });
      await db().person.deleteMany({ where: { id: { in: ids } } });
    }
  });

  test("prices checkout from persisted progress, ignores cancelled requisitions, and refunds at most once", async () => {
    const tag = `${Date.now()}-${crypto.randomUUID()}`;
    const email = `earned-checkout-${tag}@loadout.test`;
    const itemId = `earned-checkout-${tag}`;
    const owner = await db().person.create({ data: { email, displayName: "Checkout owner" } });

    try {
      // 23 previously approved hours earn one requisition. The 100 logged hours are still pending and must not
      // upgrade the discount. In particular, this update's approvedMinutes are old approved history only.
      const update = await db().project.create({
        data: { ownerId: owner.id, title: "Hardware update in review", track: "Hardware", status: "in-review", isUpdate: true, approvedMinutes: 23 * 60 },
      });
      await db().journalEntry.create({
        data: { projectId: update.id, authorId: owner.id, title: "Unreviewed journal", body: "Not approved yet", hours: 100, status: "logged" },
      });
      const cancelledPriorOrder = await db().shopOrder.create({
        data: { personId: owner.id, number: `LO-${tag}-CANCELLED-REQ`, totalOre: 100, status: "cancelled" },
      });
      await db().requisitionUse.create({ data: { personId: owner.id, orderId: cancelledPriorOrder.id, track: "Hardware" } });

      // Isolated fixture catalog item, so this test never edits an existing shop item or consumes shared stock.
      await db().shopItem.create({
        data: { id: itemId, name: "Progress test item", kind: "Bench and lab", baseOre: 1_000, tracks: ["Hardware"], active: true },
      });
      await db().shopOptionStock.create({ data: { itemId, option: "", stock: 3 } });

      const persisted = await getEarnedShopProgress(owner.id);
      expect(persisted.approved).toEqual({ Tools: 0, Systems: 0, Compute: 0, Hardware: 23 });
      expect(persisted.usedRequisitions).toEqual([]); // the cancelled order's requisition is available again

      // Model a stale internal checkout caller still passing its old preview total.
      const stalePreview = {
        personId: owner.id,
        lines: [{ itemId, quantity: 1 }],
        useRequisition: "Hardware" as const,
        approved: emptyHours,
      };
      await db().ledgerEntry.create({
        data: { personId: owner.id, projectId: update.id, amountOre: 2_000, status: "pending", kind: "approved_hours", reason: "Pending review" },
      });
      expect(await placeOrder(stalePreview)).toMatchObject({ ok: false, refusal: { code: "insufficient_ore" } });
      expect(await db().shopOptionStock.findUnique({ where: { itemId_option: { itemId, option: "" } } })).toMatchObject({ stock: 3 });

      await db().ledgerEntry.create({
        data: { personId: owner.id, amountOre: 2_000, status: "confirmed", kind: "dev_seed", reason: "Test balance", confirmedAt: new Date() },
      });
      const placed = await placeOrder(stalePreview);
      expect(placed.ok).toBe(true);
      if (!placed.ok) return;
      expect(placed.totalOre).toBe(881); // 1.9% earned discount plus one 10% Field Requisition

      const savedOrder = await db().shopOrder.findUnique({
        where: { id: placed.orderId },
        include: { lines: true, requisitions: true },
      });
      expect(savedOrder?.totalOre).toBe(881);
      expect(savedOrder?.lines).toMatchObject([{ itemId, quantity: 1, unitOre: 881 }]);
      expect(savedOrder?.requisitions.map(({ track }) => track)).toEqual(["Hardware"]);
      expect((await getEarnedShopProgress(owner.id)).usedRequisitions).toEqual([{ track: "Hardware" }]);

      expect(await cancelOrder(placed.orderId, owner.id)).toEqual({ ok: true });
      expect((await db().shopOrder.findUnique({ where: { id: placed.orderId } }))?.status).toBe("cancelled");
      expect((await getEarnedShopProgress(owner.id)).usedRequisitions).toEqual([]); // cancelled purchase restores the coupon
      expect(await db().shopOptionStock.findUnique({ where: { itemId_option: { itemId, option: "" } } })).toMatchObject({ stock: 3 });

      const retry = await cancelOrder(placed.orderId, owner.id);
      expect(retry.ok).toBe(false);
      expect(await db().ledgerEntry.count({ where: { personId: owner.id, kind: "shop_refund" } })).toBe(1);
      expect(await db().ledgerEntry.count({ where: { personId: owner.id, kind: "shop_purchase" } })).toBe(1);
    } finally {
      // Accounting rows block a person delete, so they go first; the orders take their lines with them, which frees the item.
      await db().requisitionUse.deleteMany({ where: { personId: owner.id } });
      await db().shopOrder.deleteMany({ where: { personId: owner.id } });
      await db().ledgerEntry.deleteMany({ where: { personId: owner.id } });
      await db().person.deleteMany({ where: { id: owner.id } });
      await db().shopItem.deleteMany({ where: { id: itemId } });
    }
  });
});
