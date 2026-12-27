// Claiming several orders is the single claim run once per order: the same guard, the same data call, a row of audit each.
import { expect, mock, test } from "bun:test";
import * as realGuard from "@/reviewer-dash/lib/guard";
import * as realOrders from "@/lib/platform/orders-data";

const guarded: string[] = [];
const claimed: string[] = [];
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
mock.module("@/lib/platform/db", () => ({ db: () => ({}), databaseConfigured: () => true }));
mock.module("@/reviewer-dash/lib/guard", () => ({
  ...realGuard,
  guardedAction: (name: string, req: string, fn: (...args: unknown[]) => unknown) => (...args: unknown[]) => {
    guarded.push(`${name}:${req}`);
    return fn({ session: { personId: "me" }, isOwner: false, isFulfiller: true }, ...args);
  },
}));
mock.module("@/lib/platform/orders-data", () => ({ ...realOrders, resolveOrderId: async (ref: string) => ({ id: ref.toLowerCase() }) }));
mock.module("@/lib/platform/fulfilment-data", () => ({
  commitOrder: async (id: string, actor: string) => {
    if (id === "lo-2") return { ok: false, message: "Someone has already claimed this." };
    claimed.push(`${id}:${actor}`);
    return { ok: true };
  },
}));
mock.module("@/lib/platform/custom-fulfilment-data", () => ({
  claimCustomOrder: async (id: string, actor: string) => {
    claimed.push(`custom ${id}:${actor}`);
    return { ok: true };
  },
}));

const { claimDeskOrders } = await import("./actions");

const form = (...picks: string[]) => {
  const data = new FormData();
  for (const pick of picks) data.append("pick", pick);
  return data;
};

test("each ticked order goes through the single claim, once, and a refusal is named", async () => {
  const result = await claimDeskOrders({ status: "idle" }, form("shop:LO-1", "shop:LO-2", "custom:abc", "shop:LO-1"));
  expect(claimed).toEqual(["lo-1:me", "custom abc:me"]);
  expect(guarded).toEqual(["fulfilment.claim_many:fulfiller", "fulfilment.claim:fulfiller", "fulfilment.claim:fulfiller", "custom-order.claim:fulfiller"]);
  expect(result).toEqual({ status: "error", message: "Claimed 2 orders. Not claimed: LO-2: Someone has already claimed this." });
});

test("nothing ticked claims nothing", async () => {
  expect(await claimDeskOrders({ status: "idle" }, form())).toEqual({ status: "error", message: "Tick the orders to claim first." });
});
