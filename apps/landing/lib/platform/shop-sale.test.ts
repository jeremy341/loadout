import { describe, expect, test } from "bun:test";
import { LEVEL_HOURS } from "./progress";
import { DISCOUNT_CAP_PERCENT, filterShopItems, priceFor, shopItemById, withinReach, type ShopItem, type TrackHours } from "./shop";
import { checkSaleInput, saleEndField, saleEndText, salePercentAt, SALE_MAX_PERCENT } from "./shop-sale";
import { priceOrder } from "./shop-rules";

const NOW = new Date("2026-12-22T12:00:00Z");
const hours = (over: Partial<TrackHours> = {}): TrackHours => ({ Tools: 0, Systems: 0, Compute: 0, Hardware: 0, ...over });
const item = (id: string) => shopItemById(id) as ShopItem;
const none = { Tools: 0, Systems: 0, Compute: 0, Hardware: 0 };

describe("salePercentAt", () => {
  test("no sale, or a sale that has ended, is 0", () => {
    expect(salePercentAt(null, NOW)).toBe(0);
    expect(salePercentAt({ percent: 15, endsAt: new Date("2026-12-22T11:59:00Z") }, NOW)).toBe(0);
    expect(salePercentAt({ percent: 15, endsAt: NOW }, NOW)).toBe(0);
  });

  test("a running sale gives its percent, with or without an end", () => {
    expect(salePercentAt({ percent: 15, endsAt: null }, NOW)).toBe(15);
    expect(salePercentAt({ percent: 15, endsAt: new Date("2026-12-31T23:59:00Z") }, NOW)).toBe(15);
  });

  test("a stored percent above the cap is held to it, and nonsense is 0", () => {
    expect(salePercentAt({ percent: 90, endsAt: null }, NOW)).toBe(SALE_MAX_PERCENT);
    expect(salePercentAt({ percent: -5, endsAt: null }, NOW)).toBe(0);
    expect(salePercentAt({ percent: 2.5, endsAt: null }, NOW)).toBe(0);
  });
});

describe("checkSaleInput", () => {
  test("a whole percent from 1 to the cap, and an optional end read as UTC", () => {
    expect(checkSaleInput({ percent: "15", endsAt: "" }, NOW)).toEqual({ ok: true, sale: { percent: 15, endsAt: null } });
    expect(checkSaleInput({ percent: " 40 ", endsAt: "2026-12-31T23:59" }, NOW)).toEqual({ ok: true, sale: { percent: 40, endsAt: new Date("2026-12-31T23:59:00Z") } });
  });

  test("refuses a percent outside 1 to the cap, or not whole", () => {
    for (const bad of ["0", "41", "-5", "12.5", "", "ten"]) expect(checkSaleInput({ percent: bad, endsAt: "" }, NOW).ok).toBe(false);
  });

  test("refuses an end that is not a real time, or is not after now", () => {
    expect(checkSaleInput({ percent: "10", endsAt: "2026-02-31T10:00" }, NOW).ok).toBe(false);
    expect(checkSaleInput({ percent: "10", endsAt: "tomorrow" }, NOW).ok).toBe(false);
    expect(checkSaleInput({ percent: "10", endsAt: "2026-12-22T12:00" }, NOW)).toEqual({ ok: false, message: "Pick an end after now, in UTC." });
  });
});

describe("the sale's end, written out", () => {
  test("in UTC, or until an owner ends it", () => {
    expect(saleEndText(new Date("2026-12-31T23:59:00Z"))).toBe("until 31 Dec 2026, 23:59 UTC");
    expect(saleEndText(null)).toBe("until an owner ends it");
    expect(saleEndField(new Date("2026-12-31T23:59:00Z"))).toBe("2026-12-31T23:59");
    expect(saleEndField(null)).toBe("");
  });
});

describe("prices during a shop-wide sale", () => {
  test("a General item gets the sale alone", () => {
    const price = priceFor(item("domain"), hours(), 20);
    expect(price).toEqual({ base: 25, track: null, percent: 20, sale: 20, final: 20 });
  });

  test("the sale adds to the level discount", () => {
    const approved = hours({ Hardware: LEVEL_HOURS[14] });
    const plain = priceFor(item("arduino-uno"), approved);
    const onSale = priceFor(item("arduino-uno"), approved, 10);
    expect(onSale.track).toBe("Hardware");
    expect(onSale.percent).toBeCloseTo(plain.percent + 10, 5);
    expect(onSale.sale).toBe(10);
    expect(onSale.final).toBeLessThan(plain.final);
  });

  test("the whole is capped, and the sale shows only the part it gave", () => {
    const approved = hours({ Systems: 999 });
    const plain = priceFor(item("mac-mini"), approved);
    const onSale = priceFor(item("mac-mini"), approved, 40);
    expect(onSale.percent).toBe(DISCOUNT_CAP_PERCENT);
    expect(onSale.sale).toBeCloseTo(DISCOUNT_CAP_PERCENT - plain.percent, 5);
  });

  test("no sale leaves the price as it was", () => {
    const approved = hours({ Tools: 30 });
    expect(priceFor(item("mechanical-keyboard"), approved, 0)).toEqual(priceFor(item("mechanical-keyboard"), approved));
  });

  test("the afford filter and Within reach count the sale", () => {
    const domain = item("domain");
    const query = { q: "", tag: null, sort: "featured" as const, afford: true };
    expect(filterShopItems([domain], query, hours(), 20)).toEqual([]);
    expect(filterShopItems([domain], query, hours(), 20, 20)).toEqual([domain]);
    expect(withinReach([domain], hours(), 20, 20)).toEqual([domain]);
  });

  test("checkout charges the sale price", () => {
    const line = { item: item("domain"), option: "", quantity: 2, stock: 5, active: true };
    const priced = priceOrder({ items: [line], approved: hours(), available: none, requisitionTrack: null, confirmedOre: 100, salePercent: 20 });
    expect(priced.ok && priced.value.totalOre).toBe(40);
    const full = priceOrder({ items: [line], approved: hours(), available: none, requisitionTrack: null, confirmedOre: 100 });
    expect(full.ok && full.value.totalOre).toBe(50);
  });
});
