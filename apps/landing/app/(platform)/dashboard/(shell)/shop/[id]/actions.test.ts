import { afterAll, describe, expect, mock, test } from "bun:test";

const placeOrder = mock(async () => ({ ok: false as const, refusal: { message: "Unexpected order write." } }));

mock.module("@/lib/platform/session", () => ({ requireViewer: async () => ({ id: "person-1" }) }));
mock.module("@/lib/platform/shop-ordering", () => ({ shopOrderingOn: async () => false }));
mock.module("@/lib/platform/orders-data", () => ({ placeOrder }));
mock.module("@/lib/platform/progress-data", () => ({ approvedTrackHoursForPerson: async () => ({ Tools: 0, Systems: 0, Compute: 0, Hardware: 0 }) }));
mock.module("@/lib/platform/wishlist-data", () => ({ listSaved: async () => [], saveItem: async () => ({ ok: true }), unsaveItem: async () => undefined }));
afterAll(() => mock.restore());

const { placeOrderAction } = await import("./actions");

describe("placeOrderAction", () => {
  test("ordering off refuses before calling the order writer", async () => {
    const formData = new FormData();
    formData.set("itemId", "domain");
    formData.set("quantity", "1");

    const result = await placeOrderAction({ status: "idle" }, formData);

    expect(result).toEqual({ status: "error", message: "Ordering opens later." });
    expect(placeOrder).not.toHaveBeenCalled();
  });
});
