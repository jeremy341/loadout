import { describe, expect, test } from "bun:test";
import { implicitSubmitKey } from "./reviewKeys";

const enter = { key: "Enter", ctrlKey: false, metaKey: false };

describe("Enter in the review form", () => {
  test("a plain Enter in a field is stopped, so it can't start an approval", () => {
    expect(implicitSubmitKey(enter, "INPUT")).toBe(true);
  });

  test("buttons and text areas keep their Enter", () => {
    expect(implicitSubmitKey(enter, "BUTTON")).toBe(false);
    expect(implicitSubmitKey(enter, "TEXTAREA")).toBe(false);
  });

  test("the verdict chords and other keys are left alone", () => {
    expect(implicitSubmitKey({ ...enter, ctrlKey: true }, "INPUT")).toBe(false);
    expect(implicitSubmitKey({ ...enter, metaKey: true }, "INPUT")).toBe(false);
    expect(implicitSubmitKey({ ...enter, key: "a" }, "INPUT")).toBe(false);
  });
});
