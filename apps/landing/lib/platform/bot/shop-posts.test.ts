import { describe, expect, test } from "bun:test";
import { channelPostKind } from "./channel-posts";
import { OUTBOX_TEXT_MAX } from "./outbox";
import { SHOP_HEADER, shopChanges, shopPostConfig, shopPostText, type CatalogItem, type ShopSnapshot } from "./shop-posts";

const stored = (id: string, name: string, baseOre: number, { blurb = "A blurb", active = true }: Pick<Partial<ShopSnapshot>, "blurb" | "active"> = {}): ShopSnapshot =>
  ({ id, name, baseOre, blurb, limited: false, active });
const catalogItem = (id: string, name: string, baseOre: number, blurb = "A blurb"): CatalogItem => ({ id, name, baseOre, blurb });

describe("shopChanges", () => {
  test("a first seed (nothing stored yet) reports no change, so nothing is posted", () => {
    const changes = shopChanges([], [catalogItem("a", "Alpha", 100)], []);
    expect(changes).toEqual({ added: [], retired: [], changed: [] });
    expect(shopPostText(changes)).toBeNull();
  });

  test("an item the catalog has and the database does not is added", () => {
    const changes = shopChanges([stored("a", "Alpha", 100)], [catalogItem("a", "Alpha", 100), catalogItem("c", "Fresh", 50)], []);
    expect(changes.added).toEqual([{ name: "Fresh", baseOre: 50 }]);
  });

  test("a retired item that was active is retired; one that was already off is not reported again", () => {
    const before = [stored("b", "Bee", 80), stored("d", "Dee", 90, { blurb: "x", active: false })];
    const changes = shopChanges(before, [], ["b", "d"]);
    expect(changes.retired).toEqual([{ name: "Bee" }]);
  });

  test("a changed name, price or description is reported with what changed", () => {
    const before = [stored("a", "Old", 100, { blurb: "Old words" })];
    const changes = shopChanges(before, [catalogItem("a", "New", 120, "New words")], []);
    expect(changes.changed).toEqual([{ from: "Old", name: "New", oldOre: 100, newOre: 120, renamed: true, priced: true, described: true, limited: null }]);
  });

  test("an unchanged item, or one that only differs in being switched off, is not a change", () => {
    expect(shopChanges([stored("a", "Alpha", 100)], [catalogItem("a", "Alpha", 100)], []).changed).toEqual([]);
    expect(shopChanges([stored("a", "Alpha", 100, { active: false })], [catalogItem("a", "Alpha", 100)], []).changed).toEqual([]);
  });
});

describe("shopPostText", () => {
  test("names what was added, retired and changed, with prices labelled provisional in the header", () => {
    const before = [stored("a", "Old", 100), stored("b", "Bee", 80)];
    const changes = shopChanges(before, [catalogItem("a", "New", 120), catalogItem("c", "Fresh", 50)], ["b"]);
    expect(shopPostText(changes)).toBe(`${SHOP_HEADER}\nIn the shop: Fresh for 50 Ore\nOut of the shop: Bee\nChanged: Old (now called New, price was 100 Ore, now 120 Ore)`);
    expect(SHOP_HEADER).toContain("provisional");
  });

  test("a description change is said without quoting the description", () => {
    const changes = shopChanges([stored("a", "Alpha", 100, { blurb: "secret old text" })], [catalogItem("a", "Alpha", 100, "new text")], []);
    const text = shopPostText(changes) ?? "";
    expect(text).toContain("Changed: Alpha (new description)");
    expect(text).not.toContain("secret old text");
  });

  test("names are made safe: mention and link syntax cannot survive", () => {
    const text = shopPostText({ added: [{ name: "<!channel> <@U12345678>", baseOre: 10 }], retired: [], changed: [] }) ?? "";
    expect(text).not.toContain("<");
    expect(text).not.toContain("<!channel>");
  });

  test("a long list stays inside the outbox limit and says how many were left out", () => {
    const added = Array.from({ length: 200 }, (_, index) => ({ name: `Item ${"x".repeat(60)} ${index}`, baseOre: 100 + index }));
    const text = shopPostText({ added, retired: [], changed: [] }) ?? "";
    expect(text.length).toBeLessThanOrEqual(OUTBOX_TEXT_MAX);
    const more = /Not listed here: (\d+) more\.$/.exec(text);
    expect(more).not.toBeNull();
    const shownLines = text.split("\n").length - 2;
    expect(shownLines + Number(more?.[1])).toBe(200);
  });
});

describe("shopPostConfig", () => {
  test("on needs the exact word and a channel id", () => {
    expect(shopPostConfig({ LOADOUT_SHOP_POSTS: "on", LOADOUT_SHOP_CHANNEL_ID: "C0123456789" })).toEqual({ channelId: "C0123456789" });
    expect(shopPostConfig({ LOADOUT_SHOP_POSTS: "on", LOADOUT_SHOP_CHANNEL_ID: "U0123456789" })).toBeNull();
    expect(shopPostConfig({ LOADOUT_SHOP_POSTS: "ON", LOADOUT_SHOP_CHANNEL_ID: "C0123456789" })).toBeNull();
    expect(shopPostConfig({ LOADOUT_SHOP_CHANNEL_ID: "C0123456789" })).toBeNull();
  });

  test("the shop topic is a channel post kind", () => {
    expect(channelPostKind("shop")).toBe("channel-post:shop");
  });
});

test("reports when limited availability is added or removed", () => {
  const base = stored("a", "Alpha", 100);
  const item = catalogItem("a", "Alpha", 100);
  expect(shopPostText(shopChanges([{ ...base, limited: false }], [{ ...item, limited: true }], []))).toContain("now limited");
  expect(shopPostText(shopChanges([{ ...base, limited: true }], [{ ...item, limited: false }], []))).toContain("no longer limited");
});
