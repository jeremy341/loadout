import { expect, test } from "bun:test";
import type { DocsTable } from "../../contracts/docs";
import type { PrizeFact } from "./facts";
import { extractPrizeRows, findPrizePrice, parsePriceCell } from "./prize";

const prize = (name: string, baseOre: number | null = 100): PrizeFact => ({ name, baseOre, provisional: true });

test("finds listed working prices case insensitively", () => {
  expect(findPrizePrice([prize("ESP32 starter kit", 30)], "esp32")).toEqual({ status: "found", prize: { name: "ESP32 starter kit", baseOre: 30, provisional: true } });
  expect(findPrizePrice([], "unknown")).toEqual({ status: "none" });
  expect(findPrizePrice([prize("Widget")], "   ")).toEqual({ status: "none" });
});

test("an exact name wins over longer names that contain it", () => {
  const prizes = [prize("Raspberry Pi 5, 8GB", 490), prize("Raspberry Pi 5", 300), prize("Raspberry Pi 5 case", 20)];
  expect(findPrizePrice(prizes, "raspberry pi 5")).toMatchObject({ status: "found", prize: { name: "Raspberry Pi 5", baseOre: 300 } });
});

test("an ambiguous partial match lists the names and gives no price", () => {
  const prizes = [prize("Pro Micro"), prize("Prototype board"), prize("Soldering iron")];
  expect(findPrizePrice(prizes, "pro")).toEqual({ status: "ambiguous", names: ["Pro Micro", "Prototype board"], more: 0 });
  const many = Array.from({ length: 12 }, (_, index) => prize(`Kit ${index}`));
  const result = findPrizePrice(many, "kit");
  expect(result).toMatchObject({ status: "ambiguous", more: 4 });
  expect(result.status === "ambiguous" && result.names).toHaveLength(8);
});

test("duplicate exact names are ambiguous rather than picking the first", () => {
  expect(findPrizePrice([prize("Widget", 1), prize("widget", 2)], "widget")).toMatchObject({ status: "ambiguous" });
});

test("a prize whose price is not one plain number is reported as unpriced", () => {
  expect(findPrizePrice([prize("Laptop", null)], "laptop")).toEqual({ status: "unpriced", name: "Laptop" });
});

test("price cells must be exactly one positive amount of Ore", () => {
  expect(parsePriceCell("1,020 Ore")).toBe(1020);
  expect(parsePriceCell("30 ore")).toBe(30);
  expect(parsePriceCell("**30 Ore**")).toBe(30);
  for (const cell of ["1,200–1,500 Ore", "1,200-1,500 Ore", "from 80 Ore", ", Ore", "Ore", "", "0 Ore", "12,34 Ore", "1e3 Ore", "30 Ore each", "about 30 Ore", undefined]) expect(parsePriceCell(cell)).toBeNull();
});

test("table rows with a range or malformed price are kept unpriced, never turned into a number", () => {
  const tables: DocsTable[] = [{ header: ["Prize", "Base price"], rows: [["Board", "30 Ore"], ["Range", "1,200–1,500 Ore"], ["Broken", ", Ore"], ["", "5 Ore"]] }];
  const rows = extractPrizeRows(tables, false);
  expect(rows).toEqual([{ name: "Board", baseOre: 30, provisional: false }, { name: "Range", baseOre: null, provisional: false }, { name: "Broken", baseOre: null, provisional: false }]);
  expect(rows.some((row) => Number.isNaN(row.baseOre))).toBe(false);
});
