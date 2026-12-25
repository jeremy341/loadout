import { describe, expect, test } from "bun:test";
import { BODY_MAX, checkNotification } from "./notifications";
import { customOrderNotice, type CustomOrderStep, type OrderEvent, type OrderFacts, shopOrderNotice } from "./order-notices";

const order: OrderFacts = { number: "LO-7", totalOre: 40, trackingNumber: "AB123", carrier: "PostNord" };
const EVENTS: OrderEvent[] = ["ordered", "shipped", "delivered", "cancelled", "corrected"];

describe("shopOrderNotice", () => {
  test("every state passes the notification rules and links to the orders page", () => {
    for (const event of EVENTS) {
      const { notice } = shopOrderNotice("o1", order, event);
      expect(checkNotification("order-update", notice).ok).toBe(true);
      expect(notice.href).toBe("/dashboard/orders");
      expect(notice.title).toContain("LO-7");
    }
  });

  test("a shipment names the carrier and tracking number, a refund names the Ore", () => {
    expect(shopOrderNotice("o1", order, "shipped").notice.body).toBe("Carrier: PostNord\nTracking number: AB123");
    expect(shopOrderNotice("o1", { ...order, carrier: null }, "shipped").notice.body).toBe("Tracking number: AB123");
    expect(shopOrderNotice("o1", order, "cancelled").notice.body).toBe("40 Ore went back to your balance.");
  });

  test("an undone shipment starts a new round of keys", () => {
    expect(shopOrderNotice("o1", { ...order, undone: 0 }, "shipped").key).toBe("order:o1:shipped");
    expect(shopOrderNotice("o1", { ...order, undone: 1 }, "shipped").key).toBe("order:o1:shipped:undone-1");
  });

  test("the key is one per state, and a correction is keyed by its tracking", () => {
    expect(shopOrderNotice("o1", order, "shipped").key).toBe("order:o1:shipped");
    expect(shopOrderNotice("o1", order, "corrected").key).toBe("order:o1:corrected:Tracking: PostNord AB123");
    expect(shopOrderNotice("o1", { ...order, trackingNumber: null }, "corrected").key).toBe("order:o1:corrected:");
  });
});

describe("customOrderNotice", () => {
  test("every step passes the notification rules", () => {
    const steps: CustomOrderStep[] = [
      ...(["received", "resubmitted", "changes-requested", "quote-ready", "quote-declined", "bought", "shipped", "delivered"] as const).map((step) => ({ step })),
      { step: "declined", reason: "Out of scope" },
      { step: "accepted", totalOre: 1200 },
    ];
    for (const step of steps) expect(checkNotification("order-update", customOrderNotice(step)).ok).toBe(true);
  });

  test("a long decline reason is cut to fit", () => {
    const { body } = customOrderNotice({ step: "declined", reason: "x".repeat(BODY_MAX * 2) });
    expect(Array.from(body).length).toBe(BODY_MAX);
  });
});
