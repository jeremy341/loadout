import { expect, test } from "bun:test";
import { createElement } from "react";
import { getChildComponentName } from "./chart-child-name";

function Band() {
  return null;
}
const Named = () => null;
Named.displayName = "Shown";

test("a function component is named by its displayName, then its function name", () => {
  expect(getChildComponentName(createElement(Band))).toBe("Band");
  expect(getChildComponentName(createElement(Named))).toBe("Shown");
});

test("a host element has no component name", () => {
  expect(getChildComponentName(createElement("div"))).toBe("");
});
