import { describe, expect, test } from "bun:test";
import { ANIMS, ATLAS_COLS, ATLAS_ROWS } from "./frames";

describe("the sprite atlas", () => {
  test("every animation points at a cell inside the atlas", () => {
    for (const [name, anim] of Object.entries(ANIMS)) {
      expect(anim.frames.length, name).toBeGreaterThan(0);
      for (const frame of anim.frames) {
        expect(frame, name).toBeGreaterThanOrEqual(0);
        expect(frame, name).toBeLessThan(ATLAS_COLS * ATLAS_ROWS);
      }
    }
  });
});
