import { expect, test } from "bun:test";
import { FACT_SPECS } from "./specs";

const spec = (key: string) => {
  const found = FACT_SPECS.find((item) => item.key === key);
  if (!found) throw new Error(`missing spec ${key}`);
  return found;
};

test("facts specs cover only quantities stated by the public docs", () => {
  expect(FACT_SPECS.map((item) => item.key)).toContain("ore.per_hour");
  expect(FACT_SPECS.map((item) => item.key)).toContain("levels.hours.lv20");
  expect(FACT_SPECS.map((item) => item.key)).not.toContain("levels.xp_curve");
});

test("the price caps match the wording the pricing page publishes", () => {
  const published = "Together they can't go above **40% of the base price** with a General Requisition, or **30%** with only a Field Requisition. We don't";
  expect(spec("cap.general").pattern.exec(published)?.[1]).toBe("40");
  expect(spec("cap.field").pattern.exec(published)?.[1]).toBe("30");
  const wrapped = "above **40%** of the base price\nwith a General Requisition,\nor **30%**\nwith only a Field Requisition.";
  expect(spec("cap.general").pattern.exec(wrapped)?.[1]).toBe("40");
  expect(spec("cap.field").pattern.exec(wrapped)?.[1]).toBe("30");
});

test("the field cap does not match a different sentence or a changed requisition", () => {
  expect(spec("cap.field").pattern.test("a field cap of 30% applies")).toBe(false);
  expect(spec("cap.field").pattern.test("or **30%** with a General Requisition")).toBe(false);
  expect(spec("cap.general").pattern.test("**30%** with only a Field Requisition")).toBe(false);
});
