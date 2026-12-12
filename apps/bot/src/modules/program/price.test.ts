import { expect, test } from "bun:test";
import { calculatePrice } from "./price";

test("prices from published percent points and never estimates an unpublished one", () => {
  expect(calculatePrice({ baseOre: 1000, discountPercent: 15, requisitionPercent: 10, capPercent: 40, minimumOre: 400 })).toBe(750);
  expect(calculatePrice({ baseOre: 1000, discountPercent: null, requisitionPercent: 10, capPercent: 40, minimumOre: 400 })).toBeNull();
  expect(calculatePrice({ baseOre: 101, discountPercent: 15, requisitionPercent: 0, capPercent: 40, minimumOre: 400 })).toBe(86);
});
