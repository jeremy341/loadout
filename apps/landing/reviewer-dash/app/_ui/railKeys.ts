import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { focusStops } from "./railFocus";

const RAIL_STOPS = "a.rv-rail-link, button.rv-rail-head";
const HEAD = "button.rv-rail-head";
const HEAD_KEYS = new Set(["ArrowLeft", "ArrowRight"]);

// Where each key moves focus, given the current stop and the index of the last one. The ends are clamped.
const STEPS = new Map<string, (at: number, last: number) => number>([
  ["Home", () => 0],
  ["End", (_at, last) => last],
  ["ArrowDown", (at, last) => Math.min(at + 1, last)],
  ["ArrowUp", (at) => Math.max(at - 1, 0)],
]);

export const isStepKey = (key: string) => STEPS.has(key);

export function stepIndex(key: string, at: number, count: number): number {
  const step = STEPS.get(key) ?? ((current: number) => current);
  return step(at, count - 1);
}

// Left closes an open group and Right opens a closed one; Left on a closed group and Right on an open one do nothing.
export function togglesGroup(key: string, open: boolean): boolean {
  return (key === "ArrowLeft") === open;
}

function toggleHead(e: ReactKeyboardEvent<HTMLElement>, head: HTMLElement) {
  const open = head.getAttribute("aria-expanded") === "true";
  if (!togglesGroup(e.key, open)) return;
  e.preventDefault();
  head.click();
}

function stepFocus(e: ReactKeyboardEvent<HTMLElement>, target: HTMLElement) {
  if (!isStepKey(e.key)) return;
  const stops = focusStops(e.currentTarget, RAIL_STOPS);
  const at = stops.indexOf(target);
  if (at < 0) return;
  e.preventDefault();
  stops[stepIndex(e.key, at, stops.length)].focus();
}

// Up and Down move between the rail's links and group headings, Home and End jump to the first and last, Left closes a group and
// Right opens it. Everything stays reachable with Tab as well.
export function onRailKeyDown(e: ReactKeyboardEvent<HTMLElement>) {
  const target = e.target as HTMLElement;
  if (target.matches(HEAD) && HEAD_KEYS.has(e.key)) {
    toggleHead(e, target);
    return;
  }
  stepFocus(e, target);
}
