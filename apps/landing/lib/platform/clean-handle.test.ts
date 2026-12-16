import { expect, test } from "bun:test";
import { cleanHandle } from "./clean-handle";

test("a handle is trimmed and lower-cased", () => {
  expect(cleanHandle("  Ada_L  ")).toBe("ada_l");
  expect(cleanHandle("bob")).toBe("bob");
});

test("anything that is not a string becomes an empty handle", () => {
  for (const value of [undefined, null, 7, {}, ["a"], true]) expect(cleanHandle(value)).toBe("");
});
