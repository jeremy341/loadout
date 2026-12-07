import { expect, test } from "bun:test";
import { formatNumber, formatResult, PROVISIONAL_NOTE } from "./format";

test("formats numbers and unavailable values with Slack markup", () => {
  expect(formatNumber(1234.5)).toBe("1,234.5");
  expect(formatResult({ title: "Ore", value: null, unit: "Ore" })).toContain("not published yet");
});

test("a provisional figure carries the label and the draft note; a final one does not", () => {
  const provisional = formatResult({ title: "Base Ore", value: 20, unit: "Ore", provisional: true });
  expect(provisional).toContain("20 Ore (provisional)");
  expect(provisional).toContain(PROVISIONAL_NOTE);
  expect(formatResult({ title: "Base Ore", value: 20, unit: "Ore", provisional: false })).toBe("*Base Ore:* 20 Ore");
});

test("a non-finite value is never printed", () => {
  for (const value of [Infinity, -Infinity, NaN]) {
    expect(formatNumber(value)).toBe("—");
    expect(formatResult({ title: "Ore", value, unit: "Ore", provisional: true })).toBe("*Ore:* not published yet");
  }
});
