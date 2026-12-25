import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";

const placeOrder = mock(async () => ({ ok: false as const, refusal: { message: "Unexpected order write." } }));
let orderingEnabled = false;

mock.module("@/lib/platform/session", () => ({ requireViewer: async () => ({ id: "person-1" }), requireWritableViewer: async () => ({ id: "person-1" }), requireSandboxViewer: async () => ({ id: "person-1" }), sessionShipTo: async () => null }));
mock.module("@/lib/platform/shop-ordering", () => ({ shopOrderingOn: async () => orderingEnabled }));
mock.module("@/lib/platform/eligibility-gate", () => ({ admissionRefusal: async () => null }));
mock.module("@/lib/platform/earned-shop-progress", () => ({ getEarnedShopProgress: async () => ({ approved: { Tools: 0, Systems: 0, Compute: 0, Hardware: 0 }, usedRequisitions: [] }) }));
mock.module("@/lib/platform/shop-catalogue", () => ({ buyerCatalogue: async () => ({ find: () => ({ id: "domain", name: "Domain", offShelf: false }) }) }));
mock.module("@/lib/platform/orders-data", () => ({ placeOrder, orderForRequest: async () => null }));
mock.module("@/lib/platform/wishlist-data", () => ({ listSaved: async () => [], saveItem: async () => ({ ok: true }), unsaveItem: async () => undefined }));
afterAll(() => mock.restore());
beforeEach(() => {
  orderingEnabled = false;
  placeOrder.mockClear();
});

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

  test("a missing request key is rejected before calling the order writer", async () => {
    orderingEnabled = true;
    const formData = new FormData();
    formData.set("itemId", "domain");
    formData.set("quantity", "1");

    const result = await placeOrderAction({ status: "idle" }, formData);

    expect(result).toEqual({ status: "error", message: "This order form is missing a valid request key. Refresh and try again." });
    expect(placeOrder).not.toHaveBeenCalled();
  });

  test("a malformed request key is rejected before calling the order writer", async () => {
    orderingEnabled = true;
    const formData = new FormData();
    formData.set("itemId", "domain");
    formData.set("quantity", "1");
    formData.set("requestKey", "not-a-uuid");

    const result = await placeOrderAction({ status: "idle" }, formData);

    expect(result).toEqual({ status: "error", message: "This order form is missing a valid request key. Refresh and try again." });
    expect(placeOrder).not.toHaveBeenCalled();
  });

  test("the validated request key is passed to the order writer", async () => {
    orderingEnabled = true;
    const requestKey = "a60d2cee-0c1e-4e84-b555-9c44ed07e038";
    const formData = new FormData();
    formData.set("itemId", "domain");
    formData.set("quantity", "1");
    formData.set("requestKey", requestKey);
    formData.set("expectedTotal", "120");

    await placeOrderAction({ status: "idle" }, formData);

    expect(placeOrder).toHaveBeenCalledWith(expect.objectContaining({ personId: "person-1", requestKey, expectedTotalOre: 120 }));
  });
});
