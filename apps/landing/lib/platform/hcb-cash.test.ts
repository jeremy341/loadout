import { describe, expect, test } from "bun:test";
import { getBudgetCash, loadCash, remainingCashCents, summarizeCash, type CashTransaction } from "./hcb-cash";

const row = (id: string, amount_cents: number, memo = "Payment", tags: string[] = [], pending = false): CashTransaction => ({
  id, amount_cents, memo, date: "2026-12-01", pending, tags: tags.map((label) => ({ label })),
});
const ROWS = [row("a", 10_000, "Donation"), row("b", -2_000, "Grant to someone"), row("c", -500, "Box", ["Fulfillment"], true), row("d", -300)];

// An HCB that answers the organisation and one page of transactions.
const hcb = (org: unknown, rows: unknown): typeof fetch =>
  (async (url: string | URL | Request) => Response.json(String(url).includes("/transactions") ? rows : org)) as typeof fetch;
const ORG = { slug: "test-org", transparent: true, balances: { balance_cents: 7_200 } };

describe("HCB cash", () => {
  test("money in, out, pending and where it went are summed from the rows", () => {
    expect(summarizeCash(7_200, ROWS, "2026-12-26T00:00:00Z")).toEqual({
      balanceCents: 7_200, incomingCents: 10_000, outgoingCents: 2_800, pendingCents: -500, reconciled: true, transactionCount: 4,
      fetchedAt: "2026-12-26T00:00:00Z",
      spending: [{ label: "Grants and top-ups", cents: 2_000 }, { label: "Fulfilment", cents: 500 }, { label: "Other expenses", cents: 300 }],
    });
    expect(summarizeCash(1, ROWS, "x").reconciled).toBe(false);
  });

  test("with no organisation set nothing is requested", async () => {
    let calls = 0;
    const load = async () => { calls += 1; return summarizeCash(0, [], "x"); };
    expect(await getBudgetCash("", load)).toEqual({ state: "not-connected" });
    expect(await getBudgetCash("  ", load)).toEqual({ state: "not-connected" });
    expect(calls).toBe(0);
  });

  test("a failed or malformed response is unavailable, never a figure", async () => {
    const down = (async () => new Response("no", { status: 500 })) as unknown as typeof fetch;
    for (const fetcher of [down, hcb({ ...ORG, slug: "other" }, ROWS), hcb({ ...ORG, transparent: false }, ROWS), hcb(ORG, { error: true }), hcb(ORG, [{ id: "a" }]), hcb(ORG, [ROWS[0], ROWS[0]])]) {
      expect(await getBudgetCash("test-org", (slug) => loadCash(slug, fetcher))).toEqual({ state: "unavailable" });
    }
    const good = await getBudgetCash("test-org", (slug) => loadCash(slug, hcb(ORG, ROWS)));
    expect(good.state === "ok" && good.ledger.balanceCents).toBe(7_200);
  });

  test("the remaining estimate needs a connected, matching and recent ledger", () => {
    const at = "2026-12-26T00:00:00Z";
    const ledger = summarizeCash(7_200, ROWS, at);
    const now = Date.parse(at) + 1_000;
    expect(remainingCashCents({ state: "ok", ledger }, 10_000, now)).toBe(-2_800);
    expect(remainingCashCents({ state: "ok", ledger: { ...ledger, reconciled: false } }, 0, now)).toBeNull();
    expect(remainingCashCents({ state: "ok", ledger }, 0, now + 10 * 60_000)).toBeNull();
    expect(remainingCashCents({ state: "not-connected" }, 0, now)).toBeNull();
    expect(remainingCashCents({ state: "unavailable" }, 0, now)).toBeNull();
  });
});
