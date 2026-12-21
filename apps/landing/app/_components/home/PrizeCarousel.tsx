"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useMotionPreference } from "../motion-preference";

// The planned prizes as a carousel in the way Pixl's marquee works (references/pixl, Marquee.tsx): the row of paper cards
// drifts left on its own, and it stops while the pointer is over it, while a finger is on it, and while keyboard focus is
// on it (the region takes one Tab stop for that). The list is drawn twice and the track slides by exactly one copy, so the
// loop has no jump; each copy is padded on its right (not separated by a flex gap) so that one copy is exactly half the
// track. The second copy is hidden from assistive technology and from the tab order. Owner, 20 Dec 2026: no Pause button.
//
// With motion off (system reduced motion or the site's Reduce motion setting) nothing moves: the same cards sit in a
// swipeable scroll-snap row with Previous and Next buttons and a "1 to 3 of 6" count instead.
type View = { first: number; last: number; total: number; canPrev: boolean; canNext: boolean };

// "2 of 6" when one card is in view, "1 to 3 of 6" when several are, and a blank line before the row has been measured.
function countLabel({ first, last, total }: View) {
  if (!total) return "\u00a0";
  return first === last ? `${first} of ${total}` : `${first} to ${last} of ${total}`;
}

// The moving row: the list twice over, the second copy hidden, sliding by exactly one copy.
function MovingPrizes({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="zcar zmq" role="region" aria-roledescription="carousel" aria-label={`${label}, moving; hover or focus to stop`} tabIndex={0}>
      <div className="zmq-track">
        <ul className="zprizes zmq-copy" aria-label={label}>
          {children}
        </ul>
        <ul className="zprizes zmq-copy" aria-hidden="true" inert>
          {children}
        </ul>
      </div>
    </div>
  );
}

export function PrizeCarousel({ label, children }: { label: string; children: ReactNode }) {
  const { paused: motionOff } = useMotionPreference();
  const track = useRef<HTMLUListElement>(null);
  const [state, setState] = useState<View>({ first: 1, last: 1, total: 0, canPrev: false, canNext: false });

  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    const items = Array.from(el.children) as HTMLElement[];
    const box = el.getBoundingClientRect();
    const visible = items
      .map((item, index) => ({ index, rect: item.getBoundingClientRect() }))
      .filter(({ rect }) => rect.left >= box.left - 12 && rect.right <= box.right + 12)
      .map(({ index }) => index + 1);
    const first = visible[0] ?? 1;
    const last = visible[visible.length - 1] ?? 1;
    // The ends are decided by which cards are fully in view, not by scroll distance: the row's side padding leaves a few
    // pixels of slack past the last card, and an arrow must not stay live when there is nothing left to show.
    setState({ first, last, total: items.length, canPrev: first > 1, canNext: last < items.length });
  }, []);

  useEffect(() => {
    const el = track.current;
    if (!motionOff || !el) return;
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      el.removeEventListener("scroll", measure);
      observer.disconnect();
    };
  }, [measure, motionOff]);

  const step = (direction: 1 | -1) => {
    const el = track.current;
    const items = el ? (Array.from(el.children) as HTMLElement[]) : [];
    if (!el || items.length < 2) return;
    const distance = items[1].getBoundingClientRect().left - items[0].getBoundingClientRect().left;
    const perPage = Math.max(1, Math.floor(el.clientWidth / distance));
    el.scrollBy({ left: direction * distance * perPage, behavior: "auto" });
  };

  if (!motionOff) return <MovingPrizes label={label}>{children}</MovingPrizes>;

  return (
    <div className="zcar" role="region" aria-roledescription="carousel" aria-label={label}>
      <ul className="zprizes zcar-row" ref={track} tabIndex={0} aria-label={`${label}, scroll sideways`}>
        {children}
      </ul>
      <div className="zcar-nav">
        <button type="button" className="zcar-btn" onClick={() => step(-1)} disabled={!state.canPrev} aria-label="Previous prizes">
          <span aria-hidden="true">←</span>
        </button>
        <p className="zcar-count">
          {countLabel(state)}
        </p>
        <button type="button" className="zcar-btn" onClick={() => step(1)} disabled={!state.canNext} aria-label="Next prizes">
          <span aria-hidden="true">→</span>
        </button>
      </div>
    </div>
  );
}
