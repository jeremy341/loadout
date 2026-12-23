import type { KeyboardEvent as ReactKeyboardEvent } from "react";

const TRAP_STOPS = "a[href], button:not([disabled])";

const isShown = (el: HTMLElement) => el.offsetParent !== null && !el.closest?.("[inert]");

// The controls under `root` that match `selector` and are on screen, in document order.
export function focusStops(root: HTMLElement, selector: string): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(selector)].filter(isShown);
}

// Where Tab should wrap to: Tab on the last control goes to the first, Shift+Tab on the first to the last. Null anywhere else.
export function wrapTarget(stops: HTMLElement[], at: Element | null, backwards: boolean): HTMLElement | null {
  const first = stops[0];
  const last = stops[stops.length - 1];
  const [from, to] = backwards ? [first, last] : [last, first];
  return at === from ? to : null;
}

// A modal dialog already keeps the page behind it inert, but Tab can still leave it for the browser's own controls. Tab on the last
// control goes back to the first, and Shift+Tab on the first to the last, so the drawer holds focus until it is closed.
export function wrapTab(e: ReactKeyboardEvent<HTMLElement>) {
  if (e.key !== "Tab") return;
  const stops = focusStops(e.currentTarget, TRAP_STOPS);
  if (stops.length === 0) return;
  const to = wrapTarget(stops, document.activeElement, e.shiftKey);
  if (!to) return;
  e.preventDefault();
  to.focus();
}
