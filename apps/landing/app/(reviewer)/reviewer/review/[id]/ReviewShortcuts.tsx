"use client";

import { useEffect } from "react";
import { hasModifier, readEnabled } from "@/reviewer-dash/app/_ui/shortcutKeys";

// Review page keyboard shortcuts. They click or focus the real elements (QueueNav's [data-shortcut], the owner card's
// [data-review-link], the verdict buttons) so navigation, validation, the busy state and ReviewForm's repo/demo tracking behave
// exactly like a mouse click.
//
//   ←/→ or k/j   previous ship / the next ship to review      r, d   open the repo, the demo
//   n            focus the note to the builder                 t then r, a, o, n   switch the right panel (Review, Actions, Overview, Notes)
//   Ctrl/Cmd+Enter   Approve          Ctrl/Cmd+Shift+Enter   Request changes (never a ban)
//
// T, not G, starts the panel chord: G is the desk-wide "go to" key (g o is Overview, g r is Review, Shortcuts.tsx), and those chords would
// win over a panel chord on the same letters.
//
// The single keys are ignored while typing in a field and with a modifier held. The two Enter chords are for typing: they work from
// inside the review form and from anywhere that is not a field outside it (a link, the panel tabs, the page). Validation and the
// 5 second Undo still apply. A key an element already handled (the tab list's arrows) is left alone.
const KEYS: Record<string, string> = {
  ArrowLeft: '[data-shortcut="prev"]',
  k: '[data-shortcut="prev"]',
  ArrowRight: '[data-shortcut="next"]',
  j: '[data-shortcut="next"]',
  r: '[data-review-link="repo"] a',
  d: '[data-review-link="demo"] a',
};

// After t: the panel to open, by its place in the right panel's tab list.
const PANELS: Record<string, number> = { r: 0, a: 1, o: 2, n: 3 };
const CHORD_MS = 1500;

function isTyping(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLElement && el.isContentEditable) return true;
  return el.matches("input, textarea, select");
}

const panelTabs = () => Array.from(document.querySelectorAll<HTMLElement>('[data-review-panel] [role="tab"]'));

/** Opens a panel of the right column (once it is showing, `then` runs on the next frame, when a hidden panel has become visible). */
function openPanel(index: number, then?: () => void) {
  const tab = panelTabs()[index];
  if (!tab) return false;
  if (tab.getAttribute("aria-selected") !== "true") tab.click();
  if (then) requestAnimationFrame(then);
  return true;
}

function isVerdictChord(e: KeyboardEvent): boolean {
  return e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.altKey;
}

// These chords also work while typing inside the form.
function handleVerdictChord(e: KeyboardEvent): boolean {
  if (!isVerdictChord(e)) return false;
  const active = document.activeElement;
  const inForm = !!active?.closest("[data-review-form]");
  if (isTyping(active) && !inForm) return true;

  const verdict = e.shiftKey ? "needs_changes" : "approved";
  const button = document.querySelector<HTMLButtonElement>(`[data-review-form] button[name="verdict"][value="${verdict}"]`);
  if (!button || button.disabled) return true;
  // Show the form first, so a failed check can put focus on its field.
  openPanel(0, () => button.click());
  e.preventDefault();
  return true;
}

function singleKeysEnabled(e: KeyboardEvent): boolean {
  if (hasModifier(e) || e.shiftKey) return false;
  if (isTyping(document.activeElement)) return false;
  // The desk-wide switch turns off single keys (WCAG 2.1.4).
  return readEnabled();
}

function focusNote(e: KeyboardEvent): void {
  if (!document.querySelector("[data-review-note]")) return;
  e.preventDefault();
  openPanel(0, () => document.querySelector<HTMLElement>("[data-review-note]")?.focus());
}

// An arrow key on a region that scrolls sideways moves that region, not to another ship.
function scrollsSideways(el: Element | null): boolean {
  return !!el && el.scrollWidth > el.clientWidth && /auto|scroll/.test(getComputedStyle(el).overflowX);
}

function clickShortcut(e: KeyboardEvent): void {
  const selector = KEYS[e.key];
  if (!selector) return;
  if (e.key.startsWith("Arrow") && scrollsSideways(document.activeElement)) return;
  const target = document.querySelector<HTMLElement>(selector);
  if (!target) return;
  e.preventDefault();
  target.click();
}

export function ReviewShortcuts() {
  useEffect(() => {
    let chordTimer: ReturnType<typeof setTimeout> | null = null;
    const endChord = () => {
      if (chordTimer) clearTimeout(chordTimer);
      chordTimer = null;
    };

    const handlePanelChord = (e: KeyboardEvent, key: string): boolean => {
      if (!chordTimer) return false;
      endChord();
      const panel = PANELS[key];
      // An unmatched chord ends and the key is handled as usual.
      if (panel === undefined || !openPanel(panel)) return false;
      e.preventDefault();
      panelTabs()[panel]?.focus();
      return true;
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      // Nothing behind an open dialog hears a key. A dialog the verdict form opened itself still takes the verdict chords.
      if (document.querySelector("dialog[open]") && !document.activeElement?.closest("[data-review-form]")) return;
      if (handleVerdictChord(e)) return;
      if (!singleKeysEnabled(e)) return;

      const key = e.key.toLowerCase();
      if (handlePanelChord(e, key)) return;
      if (key === "t") {
        e.preventDefault();
        chordTimer = setTimeout(endChord, CHORD_MS);
        return;
      }
      if (key === "n") {
        focusNote(e);
        return;
      }
      clickShortcut(e);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      endChord();
      document.removeEventListener("keydown", onKey);
    };
  }, []);
  return null;
}
