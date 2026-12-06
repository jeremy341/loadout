import { describe, expect, test } from "bun:test";
import type { NavGroup, NavModel } from "./nav";
import { wrapTarget } from "./railFocus";
import { isStepKey, stepIndex, togglesGroup } from "./railKeys";
import { groupCount, groupHolding, hasCount, initialOpen, onlyIf, toggled, withActive, withRemembered } from "./railModel";

const stop = (name: string) => ({ name }) as unknown as HTMLElement;

describe("rail keys", () => {
  test("Home and End jump to the ends", () => {
    expect(stepIndex("Home", 3, 6)).toBe(0);
    expect(stepIndex("End", 3, 6)).toBe(5);
  });

  test("Up and Down move one stop and stop at the ends", () => {
    expect(stepIndex("ArrowDown", 2, 6)).toBe(3);
    expect(stepIndex("ArrowDown", 5, 6)).toBe(5);
    expect(stepIndex("ArrowUp", 2, 6)).toBe(1);
    expect(stepIndex("ArrowUp", 0, 6)).toBe(0);
  });

  test("only the four moving keys step focus", () => {
    for (const key of ["ArrowDown", "ArrowUp", "Home", "End"]) expect(isStepKey(key)).toBe(true);
    for (const key of ["ArrowLeft", "ArrowRight", "Tab", "a", "constructor"]) expect(isStepKey(key)).toBe(false);
  });

  test("Left closes an open group, Right opens a closed one, nothing else toggles", () => {
    expect(togglesGroup("ArrowLeft", true)).toBe(true);
    expect(togglesGroup("ArrowRight", false)).toBe(true);
    expect(togglesGroup("ArrowLeft", false)).toBe(false);
    expect(togglesGroup("ArrowRight", true)).toBe(false);
  });
});

describe("drawer focus trap", () => {
  const stops = [stop("first"), stop("middle"), stop("last")];
  const at = (el: HTMLElement) => el as unknown as Element;

  test("Tab on the last control goes to the first", () => {
    expect(wrapTarget(stops, at(stops[2]), false)).toBe(stops[0]);
  });

  test("Shift+Tab on the first control goes to the last", () => {
    expect(wrapTarget(stops, at(stops[0]), true)).toBe(stops[2]);
  });

  test("anywhere else the browser moves focus", () => {
    expect(wrapTarget(stops, at(stops[1]), false)).toBeNull();
    expect(wrapTarget(stops, at(stops[1]), true)).toBeNull();
    expect(wrapTarget(stops, at(stops[0]), false)).toBeNull();
    expect(wrapTarget(stops, at(stops[2]), true)).toBeNull();
    expect(wrapTarget(stops, null, false)).toBeNull();
  });
});

describe("rail model", () => {
  const group: NavGroup = {
    id: "people",
    label: "People",
    glyph: "people-3",
    items: [
      { href: "/players", label: "Builders", glyph: "people-3" },
      { href: "/reviewers", label: "Reviewers", glyph: "checkmark" },
    ],
  };
  const nav: NavModel = { layout: "sidebar", primary: [], groups: [group] };

  test("a group totals the counts of its links", () => {
    expect(groupCount(group, { "/players": 3, "/reviewers": 4, "/other": 9 })).toBe(7);
    expect(groupCount(group, {})).toBe(0);
  });

  test("the group holding the page is found by its link", () => {
    expect(groupHolding(nav, "/reviewers")).toBe("people");
    expect(groupHolding(nav, "/review")).toBeNull();
    expect(groupHolding(nav, null)).toBeNull();
  });

  test("a count shows only above zero", () => {
    expect(hasCount(undefined)).toBe(false);
    expect(hasCount(0)).toBe(false);
    expect(hasCount(2)).toBe(true);
  });

  test("an attribute is present only when its condition holds", () => {
    expect(onlyIf(true, "page")).toBe("page");
    expect(onlyIf(false, "page")).toBeUndefined();
  });

  test("the group holding the page starts open", () => {
    expect(initialOpen("people")).toEqual({ people: true });
    expect(initialOpen(null)).toEqual({});
  });

  test("remembered groups sit under what this view already opened, and work with no storage", () => {
    expect(withRemembered({ people: true })).toEqual({ people: true });
  });

  test("arriving opens the group once, and a closed group stays closed until the page changes", () => {
    const open = { people: true };
    expect(withActive(open, "people")).toBe(open);
    expect(withActive({}, "people")).toEqual({ people: true });
  });

  test("toggling flips one group", () => {
    expect(toggled({ people: true }, "people")).toEqual({ people: false });
    expect(toggled({}, "people")).toEqual({ people: true });
  });
});
