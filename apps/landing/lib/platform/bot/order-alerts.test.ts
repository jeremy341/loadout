import { describe, expect, test } from "bun:test";
import { alertRecipients, ORDER_ALERT_KIND, orderAlertDedupe, orderAlertsOn, orderAlertText, type OrderAlertFacts } from "./order-alerts";

const at = new Date("2026-12-07T10:30:00.000Z");
const facts: OrderAlertFacts = {
  number: "LO-1101",
  lines: [
    { name: "Sticker pack", quantity: 2 },
    { name: "Hoodie", quantity: 1 },
  ],
  at,
};

describe("order alert text", () => {
  test("holds the order number, the item summary and the time, and nothing else", () => {
    expect(orderAlertText(facts)).toBe("Order LO-1101 placed: 2 x Sticker pack, 1 x Hoodie (2026-12-07 10:30 UTC)");
  });

  test("a caller cannot add an address, a payment or a buyer to the text: the type refuses the field", () => {
    // @ts-expect-error an address is not an order alert field, so the builder's type refuses it
    const refused = orderAlertText({ ...facts, address: "1 Example Road" });
    expect(refused).toContain("LO-1101");
  });

  test("the builder reads only the three named fields, even when a caller passes more", () => {
    const sneaky = { ...facts, address: "1 Example Road", buyerName: "Ada Buyer", payment: "card 4242", contact: "ada@example.test" };
    const text = orderAlertText(sneaky);
    expect(text).not.toContain("Example Road");
    expect(text).not.toContain("Ada");
    expect(text).not.toContain("4242");
    expect(text).not.toContain("example.test");
  });

  test("more than five item lines show five and say how many more", () => {
    const lines = Array.from({ length: 7 }, (_, index) => ({ name: `Item ${index}`, quantity: 1 }));
    expect(orderAlertText({ ...facts, lines })).toContain("1 x Item 4, and 2 more (");
  });

  test("an item name cannot carry mention or link syntax", () => {
    const text = orderAlertText({ ...facts, lines: [{ name: "<!channel> <@U12345678>", quantity: 1 }] });
    expect(text).not.toContain("<");
  });
});

describe("order alert kind, dedupe and switch", () => {
  test("the kind is a direct message kind the bot reads", () => {
    expect(ORDER_ALERT_KIND).toBe("notice:order-alert");
  });

  test("one alert per order and fulfiller", () => {
    expect(orderAlertDedupe("ord1", "p1")).toBe("notice:order-alert:ord1:p1");
    expect(orderAlertDedupe("ord1", "p2")).not.toBe(orderAlertDedupe("ord1", "p1"));
  });

  test("only the exact word on turns alerts on", () => {
    expect(orderAlertsOn({ LOADOUT_ORDER_ALERTS: "on" })).toBe(true);
    expect(orderAlertsOn({ LOADOUT_ORDER_ALERTS: "On" })).toBe(false);
    expect(orderAlertsOn({})).toBe(false);
  });
});

describe("alertRecipients", () => {
  test("keeps opted-in fulfillers who are not banned and are not the buyer", () => {
    const rows = [
      { personId: "buyer", slackId: "U00000001", bannedAt: null },
      { personId: "ok", slackId: "U00000002", bannedAt: null },
      { personId: "banned", slackId: "U00000003", bannedAt: new Date("2026-12-01T00:00:00.000Z") },
      { personId: "noslack", slackId: null, bannedAt: null },
    ];
    expect(alertRecipients(rows, "buyer")).toEqual([{ personId: "ok", slackId: "U00000002" }]);
  });
});
