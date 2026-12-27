// The pure rules of the shop additions: staff items and CSV upload, links and codes, sold-out state and the grant CSV.
import { describe, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { checkDelivery, isDeliveryLink, openDelivery, sealDelivery } from "./delivery-code";
import { faceValueUsd, grantCsv, type GrantRecord } from "./grant-records";
import { availabilityOf, SHOP_ITEMS } from "./shop";
import { checkItem, newItemId, parseShopCsv } from "./shop-item-rules";

describe("staff items", () => {
  const good = { name: " USB  hub ", kind: "Upgrades", baseOre: "25", tracks: ["tools"] };

  test("words are tidied, tracks matched by name, and parcel is the default", () => {
    expect(checkItem(good)).toMatchObject({ ok: true, value: { name: "USB hub", baseOre: 25, tracks: ["Tools"], delivery: "parcel", limited: false } });
  });

  test("a bad price, track or delivery is refused", () => {
    for (const bad of [{ baseOre: "1.5" }, { baseOre: "-1" }, { tracks: ["Cooking"] }, { delivery: "pigeon" }, { name: "" }]) {
      expect(checkItem({ ...good, ...bad }).ok).toBe(false);
    }
  });

  test("a new id is a slug with its own ending", () => {
    expect(newItemId("Raspberry Pi 5 (8 GB)", "abc123")).toBe("raspberry-pi-5-8-gb-abc123");
  });

  test("an upload reads quoted fields and names the columns it ignores", () => {
    const parsed = parseShopCsv('name,price,description,tracks,options\n"Hub, 4 port",20,"Says ""hi""",Tools;Systems,red\n');
    expect(parsed).toMatchObject({ ok: true, ignored: ["options"], items: [{ name: "Hub, 4 port", baseOre: 20, blurb: 'Says "hi"', tracks: ["Tools", "Systems"], kind: "Other", line: 2 }] });
  });

  test("one bad line refuses the file and says which", () => {
    expect(parseShopCsv("name,price\nHub,20\nHub,30\n")).toMatchObject({ ok: false, errors: ["Line 3: Hub is in the file twice."] });
    expect(parseShopCsv("item,cost\nHub,20\n").ok).toBe(false);
  });
});

describe("links and codes", () => {
  const env = { LOADOUT_PII_KEY: randomBytes(32).toString("hex") };

  test("sealed with the key, unreadable without it, and refused when there is none", () => {
    const sealed = sealDelivery({ value: "CODE-1234", note: null }, env);
    expect(sealed).toStartWith("enc:v1:");
    expect(sealed).not.toContain("CODE-1234");
    expect(openDelivery(sealed, env)).toEqual({ value: "CODE-1234", note: null });
    expect(openDelivery(sealed, {})).toBeNull();
    expect(sealDelivery({ value: "CODE-1234", note: null }, {})).toBeNull();
  });

  test("only an https address is offered as a link", () => {
    expect(isDeliveryLink("https://example.test/redeem")).toBe(true);
    expect(isDeliveryLink("javascript:alert(1)")).toBe(false);
    expect(isDeliveryLink("CODE-1234")).toBe(false);
    expect(checkDelivery({ value: "   " }).ok).toBe(false);
  });
});

describe("stock on the buyer pages", () => {
  const item = SHOP_ITEMS[0]!;

  test("sold out at zero, a count when few are left, and unknown stock says nothing", () => {
    expect(availabilityOf({ ...item, stock: 0 })).toMatchObject({ soldOut: true });
    expect(availabilityOf({ ...item, stock: 3 })).toEqual({ soldOut: false, left: 3 });
    expect(availabilityOf({ ...item, stock: null })).toEqual({ soldOut: false, left: null });
  });
});

describe("grant records", () => {
  const record: GrantRecord = {
    id: "o1",
    number: "LO-1001",
    status: "placed",
    createdAt: new Date("2026-12-23T10:00:00Z"),
    sentAt: null,
    sentBy: null,
    lines: [{ itemId: "book-grant", name: "$25 technical book grant", quantity: 2, faceValueUsd: 25 }],
    totalOre: 120,
    budgetCents: 5220,
    flagged: false,
    buyerName: "=HYPERLINK(1)",
    buyerHandle: null,
    buyerEmail: "builder@example.test",
    buyerId: "p1",
  };

  test("a face value is read only when the name states exactly one", () => {
    expect(faceValueUsd("$50 hard drive grant")).toBe(50);
    expect(faceValueUsd("Aseprite license")).toBeNull();
    expect(faceValueUsd("$10 or $20 grant")).toBeNull();
  });

  test("emails are in the waiting file only, and a formula is quoted as text", () => {
    expect(grantCsv([record], "waiting")).toContain("builder@example.test");
    expect(grantCsv([record], "all")).not.toContain("builder@example.test");
    expect(grantCsv([record], "all")).toContain('"\'=HYPERLINK(1)"');
  });
});

test("an item cannot be priced 0 Ore, typed or uploaded", () => {
  expect(checkItem({ name: "Free thing", kind: "Other", baseOre: 0 })).toEqual({ ok: false, message: "Enter a price in whole Ore, from 1 to 100,000." });
  expect(parseShopCsv("name,price\nFree thing,0").ok).toBe(false);
});
