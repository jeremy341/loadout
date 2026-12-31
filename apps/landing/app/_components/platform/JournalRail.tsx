"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import "./journal-cards.css";

const Arrow = ({ flip = false }: Readonly<{ flip?: boolean }>) => (
  <svg viewBox="0 0 12 12" width="16" height="16" shapeRendering="crispEdges" aria-hidden="true" focusable="false" style={flip ? { transform: "scaleX(-1)" } : undefined}>
    <path d="M1 5h1v2H1zM2 4h1v4H2zM3 3h1v6H3zM4 2h1v8H4zM5 1h1v10H5zM6 4h5v4H6z" />
  </svg>
);

type Edge = { start: boolean; end: boolean };

// Whether the strip is at its first and last card, with two pixels of slack for fractional scrolling.
function edgesOf(node: HTMLElement): Edge {
  return { start: node.scrollLeft <= 2, end: node.scrollLeft + node.clientWidth >= node.scrollWidth - 2 };
}

// A plain Left or Right arrow, with no modifier and not already handled.
const MODIFIERS = ["altKey", "ctrlKey", "metaKey", "shiftKey"] as const;
const DIRECTIONS: Record<string, 1 | -1> = { ArrowRight: 1, ArrowLeft: -1 };

function railDirection(event: globalThis.KeyboardEvent): 1 | -1 | null {
  const plain = !event.defaultPrevented && MODIFIERS.every((key) => !event[key]);
  return plain ? (DIRECTIONS[event.key] ?? null) : null;
}

const KEY_OWNERS = "input, textarea, select, [contenteditable], [role=tablist], dialog, [role=grid]";

// The strip takes the key only when it shows, can scroll, and the key was not pressed where it already means something.
function stripTakesKey(node: HTMLElement | null, target: EventTarget | null): node is HTMLElement {
  if (!node?.offsetParent || node.scrollWidth <= node.clientWidth) return false;
  return !(target as Element | null)?.closest?.(KEY_OWNERS);
}

// The arrow keys work from anywhere on the page, except where they already mean something: a field, a tab row or a dialog.
function useArrowKeys(strip: RefObject<HTMLUListElement | null>, move: (direction: 1 | -1) => void) {
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      const direction = railDirection(event);
      if (direction === null || !stripTakesKey(strip.current, event.target)) return;
      event.preventDefault();
      move(direction);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [move, strip]);
}

// The journal cards in one row, left to right. Scrolling is native (scroll snap); the two buttons and the Left and Right arrow
// keys move it by one card, and a button is off at its end. The cards come in as children from the server.
export function JournalRail({ head, children }: Readonly<{ head: ReactNode; children: ReactNode }>) {
  const stripId = useId();
  const strip = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState<Edge>({ start: true, end: true });

  const measure = useCallback(() => {
    if (strip.current) setEdge(edgesOf(strip.current));
  }, []);

  useEffect(() => {
    // A row that was hidden behind another tab has no width until it shows, so its size is watched, not the window's.
    const node = strip.current;
    if (!node) return;
    const watch = new ResizeObserver(measure);
    watch.observe(node);
    return () => watch.disconnect();
  }, [measure]);

  const move = useCallback((direction: 1 | -1) => {
    const node = strip.current;
    // The last one: on a phone the "Log a session" slot in front is narrower than a card.
    const card = node?.querySelector("li:last-child");
    if (!node || !card) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    node.scrollBy({ left: (card.getBoundingClientRect().width + 16) * direction, behavior: calm ? "auto" : "smooth" });
  }, []);
  useArrowKeys(strip, move);

  return (
    <>
      <div className="pf-jc-head">
        {head}
        <span className="pf-jc-hatch" aria-hidden="true" />
        <div className="pf-jc-arrows">
          <button type="button" className="pf-jc-arrow" aria-label="Newer entries" aria-controls={stripId} aria-keyshortcuts="ArrowLeft" disabled={edge.start} onClick={() => move(-1)}>
            <Arrow />
          </button>
          <button type="button" className="pf-jc-arrow" aria-label="Older entries" aria-controls={stripId} aria-keyshortcuts="ArrowRight" disabled={edge.end} onClick={() => move(1)}>
            <Arrow flip />
          </button>
        </div>
      </div>
      <ul id={stripId} ref={strip} className="pf-jc-strip" onScroll={measure}>
        {children}
      </ul>
    </>
  );
}
