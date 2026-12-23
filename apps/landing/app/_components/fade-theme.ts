import type { MouseEvent } from "react";
import { flushSync } from "react-dom";

// Whether a press should crossfade: a pointer press, motion allowed, and a browser with view transitions.
export function fadesTheme(event: MouseEvent): boolean {
  const root = document.documentElement;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches || root.dataset.motionPaused === "true";
  return event.detail !== 0 && !still && Boolean(document.startViewTransition);
}

// Applies a theme change, crossfading the page when the press allows it (the CSS is in app/motion.css). A crossfade takes the
// press over, so a <label> does not also toggle its checkbox.
export function fadeTheme(event: MouseEvent, apply: () => void): void {
  if (!fadesTheme(event)) {
    apply();
    return;
  }
  event.preventDefault();
  const root = document.documentElement;
  root.dataset.themeFading = "true";
  void document.startViewTransition(() => flushSync(apply)).finished.finally(() => delete root.dataset.themeFading);
}
