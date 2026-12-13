import { describe, expect, test } from "bun:test";
import { rockBottomName } from "./rock-bottom-names";

describe("the 404 names", () => {
  test("knows Orry, Goose Lee and Hannes, with a link to the characters page", () => {
    expect(rockBottomName("/orry")?.link?.href).toBe("/docs/characters#orry");
    expect(rockBottomName("/goose")?.link?.href).toBe("/docs/characters#goose-lee");
    expect(rockBottomName("/hannes")?.line).toContain("Hannes");
  });

  test("the other names in the list have a line", () => {
    for (const path of ["/mole", "/duck", "/jerry", "/dig", "/shaft"]) expect(rockBottomName(path)?.line).toBeTruthy();
  });

  test("ignores case and a trailing slash", () => {
    expect(rockBottomName("/ORRY/")).toBe(rockBottomName("/orry"));
  });

  test("returns nothing for other addresses", () => {
    for (const path of ["", "/", "/definitely-not-a-page", "/orry/deeper", "/docs/orry", "/constructor", "/toString", "/orryx"]) {
      expect(rockBottomName(path)).toBeNull();
    }
  });

  test("no line carries a number, a dash used as punctuation, or a word about the bots", () => {
    for (const path of ["/orry", "/goose", "/hannes", "/jerry", "/dig", "/shaft"]) {
      const line = rockBottomName(path)!.line;
      expect(line).not.toMatch(/\d|—|–|\bbot\b|slack/i);
    }
  });
});
