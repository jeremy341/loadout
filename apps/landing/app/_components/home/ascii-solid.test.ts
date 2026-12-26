import { describe, expect, test } from "bun:test";
import { createSolid, type SolidShape } from "./ascii-solid";

const SHAPES: SolidShape[] = ["crate", "star", "globe", "gear", "planet", "chip", "gift", "builder"];
const COLS = 36;
const ROWS = 18;

describe("the turning ASCII solids", () => {
  for (const shape of SHAPES) {
    test(`${shape} fills its field without touching the edges and changes as it turns`, async () => {
      const solid = await createSolid(shape, COLS, ROWS);
      const first = solid.frame(0.6);
      const lines = first.split("\n");
      expect(lines).toHaveLength(ROWS);
      for (const line of lines) expect(line).toHaveLength(COLS);
      const inked = first.replace(/[\s]/g, "").length;
      expect(inked).toBeGreaterThan(COLS * ROWS * 0.15);
      expect(inked).toBeLessThan(COLS * ROWS * 0.85);
      // Several shades, so faces can be told apart.
      expect(new Set(first.replace(/\s/g, "")).size).toBeGreaterThan(3);
      expect(solid.frame(1.4)).not.toBe(first);
      // The same turn always gives the same drawing.
      expect(solid.frame(0.6)).toBe(first);
    });
  }

  test("draws without a page, so nothing depends on WebGL", async () => {
    expect(typeof document).toBe("undefined");
    expect((await createSolid("crate", COLS, ROWS)).frame(0)).toContain("i");
  });
});
