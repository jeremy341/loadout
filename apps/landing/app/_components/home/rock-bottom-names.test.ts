import { describe, expect, test } from "bun:test";
import { rockBottomName } from "./rock-bottom-names";

describe("the 404 names", () => {
  test("knows Orry, Goose Lee and Hannes, with a link to the characters page", () => {
    expect(rockBottomName("/orry")?.link?.href).toBe("/docs/characters#orry");
    expect(rockBottomName("/goose")?.link?.href).toBe("/docs/characters#goose-lee");
    expect(rockBottomName("/hannes")?.line).toContain("Hannes");
  });

  test("ignores case and a trailing slash", () => {
    expect(rockBottomName("/ORRY/")).toBe(rockBottomName("/orry"));
  });

  test("returns nothing for other addresses", () => {
    for (const path of ["", "/", "/definitely-not-a-page", "/orry/deeper", "/docs/orry", "/constructor", "/toString", "/orryx"]) {
      expect(rockBottomName(path)).toBeNull();
    }
  });
});
