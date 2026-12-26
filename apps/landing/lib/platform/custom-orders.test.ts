import { describe, expect, test } from "bun:test";
import {
  CUSTOM_ORDERS_CLOSED_NOTICE,
  CUSTOM_ORDER_STATUSES,
  CUSTOM_ORDERS_REQUIRED_LEVEL,
  acceptCustomOrderQuote,
  calculateCustomQuote,
  canSubmitCustomOrder,
  checkCustomOrderQuote,
  checkCustomOrderRequest,
  customOrdersEnabled,
  requestEligibility,
  transitionCustomOrder,
  type AcceptCustomOrderTx,
  type CustomOrderQuoteSnapshot,
  type CustomOrderStatus,
} from "./custom-orders";
import type { RequisitionCounts } from "./requisitions";
import type { Track } from "./progress";
import type { TrackHours } from "./shop";

const emptyHours: TrackHours = { Tools: 0, Systems: 0, Compute: 0, Hardware: 0 };

describe("Custom Orders activation and request eligibility", () => {
  test("the feature is off by default and only the explicit switch opens it", () => {
    expect(customOrdersEnabled({})).toBe(false);
    expect(customOrdersEnabled({ LOADOUT_CUSTOM_ORDERS_ENABLED: "true" })).toBe(false);
    expect(customOrdersEnabled({ LOADOUT_CUSTOM_ORDERS_ENABLED: "on" })).toBe(true);
    expect(CUSTOM_ORDERS_CLOSED_NOTICE).toBe("Custom Orders open after the first run.");
  });

  test("the submit gate refuses requests while the feature flag is off", () => {
    expect(canSubmitCustomOrder({ enabled: false, eligibility: { eligible: true, provisional: true } })).toMatchObject({ ok: false, code: "feature_off" });
  });

  test("a request needs at least one approved project", () => {
    expect(requestEligibility({ approvedProjectCount: 0, approvedFlagshipCount: 0, trackHours: emptyHours })).toMatchObject({ eligible: false, code: "approved_project_required" });
  });

  test("an unset level requirement permits an approved builder and marks the rule provisional", () => {
    expect(CUSTOM_ORDERS_REQUIRED_LEVEL).toBeNull();
    expect(requestEligibility({ approvedProjectCount: 2, approvedFlagshipCount: 0, trackHours: emptyHours })).toMatchObject({ eligible: false, code: "flagship_required" });
    expect(requestEligibility({ approvedProjectCount: 1, approvedFlagshipCount: 1, trackHours: emptyHours })).toMatchObject({ eligible: true, provisional: true });
  });

  test("a configured level requirement is checked without guessing a tier", () => {
    expect(requestEligibility({ approvedProjectCount: 1, approvedFlagshipCount: 1, trackHours: { ...emptyHours, Tools: 15 }, requiredLevel: 4 })).toMatchObject({ eligible: false, code: "required_level" });
    expect(requestEligibility({ approvedProjectCount: 1, approvedFlagshipCount: 1, trackHours: { ...emptyHours, Tools: 16 }, requiredLevel: 4 })).toMatchObject({ eligible: true, provisional: false });
  });
});

describe("Custom Order request validation", () => {
  test("accepts a complete request with an HTTPS supplier and optional project link", () => {
    const result = checkCustomOrderRequest({
      itemName: "Mini PC",
      supplierUrl: "https://shop.example/mini-pc",
      specifications: "16 GB RAM, two NVMe slots, 2.5 GbE",
      technicalUse: "Run the project's build and test services while my main PC is off.",
      projectUrl: "https://loadout.example/projects/server-tool",
      country: "Germany",
    });
    expect(result.ok).toBe(true);
  });

  test("rejects a non-HTTPS supplier link", () => {
    expect(checkCustomOrderRequest({ itemName: "Mini PC", supplierUrl: "http://shop.example/item", specifications: "16 GB RAM", technicalUse: "Run test services", country: "Germany" })).toMatchObject({ ok: false, field: "supplierUrl" });
  });

  test("rejects supplier links containing credentials", () => {
    expect(checkCustomOrderRequest({ itemName: "Mini PC", supplierUrl: "https://user:pass@shop.example/item", specifications: "16 GB RAM", technicalUse: "Run test services", country: "Germany" })).toMatchObject({ ok: false, field: "supplierUrl" });
  });
});

describe("Custom Order state machine", () => {
  const valid: [CustomOrderStatus | null, string, CustomOrderStatus][] = [
    [null, "submit", "submitted"],
    ["submitted", "request_changes", "changes_requested"],
    ["submitted", "issue_quote", "quoted"],
    ["submitted", "staff_decline", "declined"],
    ["changes_requested", "resubmit", "submitted"],
    ["quoted", "replace_quote", "quoted"],
    ["quoted", "accept_quote", "accepted"],
    ["quoted", "decline_quote", "offer_declined"],
    ["changes_requested", "staff_decline", "declined"],
    ["quoted", "staff_decline", "declined"],
  ];

  for (const [status, action, next] of valid) {
    test(`${status ?? "new"} + ${action} -> ${next}`, () => {
      expect(transitionCustomOrder(status, action as never)).toEqual({ ok: true, status: next });
    });
  }

  test("every status and action pair outside the table is illegal", () => {
    const actions = ["submit", "request_changes", "issue_quote", "staff_decline", "resubmit", "replace_quote", "accept_quote", "decline_quote"] as const;
    const allowed = new Set(valid.map(([status, action]) => `${status ?? "new"}:${action}`));
    for (const status of [null, ...CUSTOM_ORDER_STATUSES]) {
      for (const action of actions) {
        if (allowed.has(`${status ?? "new"}:${action}`)) continue;
        expect(transitionCustomOrder(status, action)).toMatchObject({ ok: false, code: "illegal_transition" });
      }
    }
  });

  test("terminal and unrelated states reject illegal transitions", () => {
    for (const status of ["accepted", "declined", "offer_declined"] as const) {
      expect(transitionCustomOrder(status, "replace_quote")).toMatchObject({ ok: false, code: "illegal_transition" });
      expect(transitionCustomOrder(status, "request_changes")).toMatchObject({ ok: false, code: "illegal_transition" });
    }
    expect(transitionCustomOrder("submitted", "accept_quote")).toMatchObject({ ok: false, code: "illegal_transition" });
    expect(transitionCustomOrder("changes_requested", "issue_quote")).toMatchObject({ ok: false, code: "illegal_transition" });
  });
});

describe("Custom Order quote pricing", () => {
  test("validates every required reviewer quote term", () => {
    expect(checkCustomOrderQuote({
      exactItem: "Mini PC, 16 GB RAM",
      baseOre: "400",
      tracks: ["Systems"],
      discountNote: "Working Systems level discount.",
      requisitionEligible: "on",
      requisitionNote: "One matching Field Requisition may apply.",
      deliveryTerms: "Supplier delivery to the country on the request is still to be checked.",
    })).toMatchObject({ ok: true, value: { exactItem: "Mini PC, 16 GB RAM", baseOre: 400, tracks: ["Systems"], requisitionEligible: true } });
  });

  test("does not invent a base price and rejects invalid Requisition terms", () => {
    expect(checkCustomOrderQuote({ exactItem: "Mini PC", baseOre: "", tracks: ["Tools"], discountNote: "No discount.", requisitionEligible: false, requisitionNote: "Not eligible.", deliveryTerms: "Check delivery." })).toMatchObject({ ok: false, field: "baseOre" });
    expect(checkCustomOrderQuote({ exactItem: "Mini PC", baseOre: "399", tracks: ["Tools"], discountNote: "No discount.", requisitionEligible: "on", requisitionNote: "Requisition eligible.", deliveryTerms: "Check delivery terms." })).toMatchObject({ ok: false, field: "requisitionEligible" });
  });

  test("requires quote and delivery notes long enough to explain a staff decision", () => {
    expect(checkCustomOrderQuote({ exactItem: "Mini PC", baseOre: "400", tracks: ["Tools"], discountNote: "None", requisitionEligible: false, requisitionNote: "Not applicable", deliveryTerms: "Check supplier." })).toMatchObject({ ok: false, field: "discountNote" });
  });

  test("staff-entered base Ore uses existing level and Requisition calculations", () => {
    const result = calculateCustomQuote({
      baseOre: 400,
      tracks: ["Tools"],
      approvedHours: emptyHours,
      requisitionEligible: true,
    });
    expect(result).toMatchObject({
      ok: true,
      baseOre: 400,
      discountPercent: 0,
      priceWithoutRequisitionOre: 400,
      requisitionEligible: true,
      priceWithRequisitionOre: 360,
    });
  });

  test("a Requisition is ineligible below the published minimum or without a matching track", () => {
    expect(calculateCustomQuote({ baseOre: 399, tracks: ["Tools"], approvedHours: emptyHours, requisitionEligible: true })).toMatchObject({ ok: true, requisitionEligible: false, priceWithRequisitionOre: 399 });
    expect(calculateCustomQuote({ baseOre: 500, tracks: [], approvedHours: emptyHours, requisitionEligible: true })).toMatchObject({ ok: true, requisitionEligible: false, priceWithRequisitionOre: 500 });
  });

  test("a quote already at the 40% cap does not take a Requisition", () => {
    const result = calculateCustomQuote({ baseOre: 1000, tracks: ["Tools"], approvedHours: { ...emptyHours, Tools: 999 }, requisitionEligible: true, salePercent: 20 });
    expect(result).toMatchObject({ ok: true, priceWithoutRequisitionOre: 600, requisitionEligible: false, priceWithRequisitionOre: 600 });
  });
});

type FakeState = {
  status: CustomOrderStatus;
  quote: CustomOrderQuoteSnapshot;
  personId: string;
  confirmedOre: number;
  available: RequisitionCounts;
  acceptance: { quoteId: string; totalOre: number; requisitionTrack: Track | null } | null;
  ledger: { amountOre: number; status: string; kind: string; reason: string }[];
  events: number;
  audits: number;
  requisitionUses: Track[];
};

function fakeAcceptanceTx(state: FakeState): AcceptCustomOrderTx {
  return {
    async loadOrderForUpdate(orderId) {
      if (orderId !== "order-1") return null;
      return {
        id: orderId,
        personId: state.personId,
        status: state.status,
        currentQuoteId: state.quote.id,
        currentQuote: state.quote,
        acceptance: state.acceptance,
      };
    },
    async confirmedOre() { return state.confirmedOre; },
    async availableRequisitions() { return state.available; },
    async moveToAccepted(orderId, quoteId) {
      if (orderId !== "order-1" || quoteId !== state.quote.id || state.status !== "quoted") return false;
      state.status = "accepted";
      return true;
    },
    async createAcceptance(input) { state.acceptance = { quoteId: input.quoteId, totalOre: input.totalOre, requisitionTrack: input.requisitionTrack }; },
    async recordRequisitionUse(_personId, track) { state.requisitionUses.push(track); },
    async appendLedger(_personId, input) { state.ledger.push(input); },
    async createEvent() { state.events += 1; },
    async recordAudit() { state.audits += 1; },
  };
}

function acceptanceState(confirmedOre = 500): FakeState {
  const price = calculateCustomQuote({ baseOre: 400, tracks: ["Tools"], approvedHours: emptyHours, requisitionEligible: true });
  if (!price.ok) throw new Error("quote should be valid");
  return {
    status: "quoted",
    quote: { id: "quote-1", version: 1, exactItem: "Mini PC, 16 GB RAM", ...price },
    personId: "person-1",
    confirmedOre,
    available: { Tools: 1, Systems: 0, Compute: 0, Hardware: 0 },
    acceptance: null,
    ledger: [],
    events: 0,
    audits: 0,
    requisitionUses: [],
  };
}

describe("Custom Order acceptance and Ore ledger", () => {
  test("acceptance writes one confirmed Ore debit and one Requisition use", async () => {
    const state = acceptanceState();
    const tx = fakeAcceptanceTx(state);
    const input = { orderId: "order-1", personId: "person-1", quoteId: "quote-1", useRequisition: true };

    const first = await acceptCustomOrderQuote(tx, input);
    const repeated = await acceptCustomOrderQuote(tx, input);

    expect(first).toMatchObject({ ok: true, totalOre: 360, requisitionTrack: "Tools", alreadyAccepted: false });
    expect(repeated).toMatchObject({ ok: true, totalOre: 360, requisitionTrack: "Tools", alreadyAccepted: true });
    expect(state.ledger).toEqual([{ amountOre: -360, status: "confirmed", kind: "shop_purchase", reason: "Custom Order order-1" }]);
    expect(state.acceptance).toEqual({ quoteId: "quote-1", totalOre: 360, requisitionTrack: "Tools" });
    expect(state.requisitionUses).toEqual(["Tools"]);
    expect(state.events).toBe(1);
    expect(state.audits).toBe(1);
  });

  test("insufficient confirmed Ore cannot accept or create a ledger entry", async () => {
    const state = acceptanceState(359);
    const result = await acceptCustomOrderQuote(fakeAcceptanceTx(state), { orderId: "order-1", personId: "person-1", quoteId: "quote-1", useRequisition: true });
    expect(result).toMatchObject({ ok: false, code: "insufficient_ore" });
    expect(state.ledger).toHaveLength(0);
    expect(state.status).toBe("quoted");
  });

  test("a stale quote version cannot be accepted", async () => {
    const state = acceptanceState();
    const result = await acceptCustomOrderQuote(fakeAcceptanceTx(state), { orderId: "order-1", personId: "person-1", quoteId: "quote-old", useRequisition: false });
    expect(result).toMatchObject({ ok: false, code: "stale_quote" });
    expect(state.ledger).toHaveLength(0);
    expect(state.status).toBe("quoted");
  });

  test("a participant cannot accept another person's request", async () => {
    const state = acceptanceState();
    const result = await acceptCustomOrderQuote(fakeAcceptanceTx(state), { orderId: "order-1", personId: "person-2", quoteId: "quote-1", useRequisition: false });
    expect(result).toMatchObject({ ok: false, code: "not_found" });
    expect(state.ledger).toHaveLength(0);
  });
});
