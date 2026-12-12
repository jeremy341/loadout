import { expect, test } from "bun:test";
import { MAX_BASE_ORE, MAX_HOURS, MAX_LEVEL, MAX_PERCENT, MAX_QUERY_LENGTH, parseCalc } from "./parse";

test("parses forgiving calculator forms", () => {
  expect(parseCalc("ORE 3 hours")).toEqual({ kind: "ore", hours: 3, era: false });
  expect(parseCalc("ore 3 era")).toEqual({ kind: "ore", hours: 3, era: true });
  expect(parseCalc("ore 2.5")).toEqual({ kind: "ore", hours: 2.5, era: false });
  expect(parseCalc("xp 2 Systems")).toEqual({ kind: "xp", hours: 2, track: "Systems" });
  expect(parseCalc("level 15")).toEqual({ kind: "level", level: 15 });
  expect(parseCalc("price 1000 15 requisition")).toEqual({ kind: "price", baseOre: 1000, discountPercent: 15, requisition: "field" });
  expect(parseCalc("price 1000 15 general")).toMatchObject({ requisition: "general" });
  expect(parseCalc("price 1000 15")).toMatchObject({ requisition: "none" });
  expect(parseCalc("prize ESP32")).toEqual({ kind: "prize", query: "ESP32" });
  expect(parseCalc("nonsense")).toBeNull();
  expect(parseCalc("")).toBeNull();
  expect(parseCalc("prize")).toBeNull();
});

test("only plain decimal numbers are accepted", () => {
  const kindOf = (raw: string) => parseCalc(raw)?.kind ?? null;
  for (const bad of ["0x10", "0X0f", "1e3", "1E3", "Infinity", "-Infinity", "NaN", "-5", "+5", "1_000", "1,000", ".5", "5.", "0b11", "abc", "1e308", " "]) {
    expect(kindOf(`ore ${bad} era`)).not.toBe("ore");
    expect(kindOf(`xp ${bad}`)).not.toBe("xp");
    expect(kindOf(`level ${bad}`)).not.toBe("level");
    expect(kindOf(`price ${bad} 15`)).not.toBe("price");
    expect(kindOf(`price 100 ${bad}`)).not.toBe("price");
  }
  expect(parseCalc("ore 0x10")).toBeNull();
  expect(parseCalc("level 0x0f")).toBeNull();
  expect(parseCalc("ore -3")).toBeNull();
  expect(parseCalc("ore")).toBeNull();
});

test("absurdly large numbers get an explicit too-large result, never Infinity", () => {
  const tooLarge = { kind: "invalid", reason: "too-large" } as const;
  expect(parseCalc(`ore ${MAX_HOURS + 1}`)).toEqual(tooLarge);
  expect(parseCalc(`ore ${MAX_HOURS}`)).toMatchObject({ kind: "ore", hours: MAX_HOURS });
  expect(parseCalc(`xp ${MAX_HOURS + 1} Tools`)).toEqual(tooLarge);
  expect(parseCalc("ore 1" + "0".repeat(400))).toEqual(tooLarge);
  expect(parseCalc(`level ${MAX_LEVEL + 1}`)).toEqual(tooLarge);
  expect(parseCalc(`price ${MAX_BASE_ORE + 1} 15`)).toEqual(tooLarge);
  expect(parseCalc(`price 1000 ${MAX_PERCENT + 1}`)).toEqual(tooLarge);
  expect(parseCalc(`price ${MAX_BASE_ORE} ${MAX_PERCENT}`)).toMatchObject({ kind: "price" });
});

test("levels must be whole numbers and prize queries are bounded", () => {
  expect(parseCalc("level 15.5")).toBeNull();
  expect(parseCalc(`prize ${"a".repeat(MAX_QUERY_LENGTH + 1)}`)).toBeNull();
  expect(parseCalc(`prize ${"a".repeat(MAX_QUERY_LENGTH)}`)).toMatchObject({ kind: "prize" });
});
