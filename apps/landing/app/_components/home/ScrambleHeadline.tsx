"use client";

import { Fragment, useEffect, useRef } from "react";
import { useMotionPreference } from "../motion-preference";

// The hero headline. Its letters resolve out of terminal glyphs once on load, ripple again under the pointer, and replay when a
// hero button takes focus, then always settle. Every letter keeps its real glyph in the layout (only made transparent while
// a glyph is drawn over it with ::after), so nothing moves and the two-line wrap at 1440px cannot change. The h1 carries the
// full text as its label and the lettered copy is aria-hidden. With motion off nothing runs and the plain text stays.
// Redraws write attributes straight to the DOM, not through React.
const GLYPHS = "!<>-_/\\[]{}=+*^?#%&01";
const LETTER = /[A-Za-z0-9]/;
const FRAME_MS = 48; // how often a scrambling letter picks a new glyph
const LOAD_BASE_MS = 380; // the first letter settles after this
const LOAD_STAGGER_MS = 26; // each next letter settles this much later
const RIPPLE = 2; // neighbours on each side that join the hovered letter

type Line = { text: string; className: string };

export function ScrambleHeadline({ label, lines }: { label: string; lines: readonly Line[] }) {
  const { paused } = useMotionPreference();
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const root = heading.current;
    if (!root || paused) return;
    const hero = root.closest<HTMLElement>(".zhero");
    const cells = Array.from(root.querySelectorAll<HTMLElement>(".zs-c"));
    const until = new Array<number>(cells.length).fill(0);
    let frame = 0;
    let lastDraw = 0;
    let hovered = -1;

    const settle = (index: number) => { until[index] = 0; cells[index].removeAttribute("data-g"); };
    const draw = (now: number) => {
      frame = 0;
      const redraw = now - lastDraw >= FRAME_MS;
      if (redraw) lastDraw = now;
      let live = false;
      cells.forEach((cell, index) => {
        if (!until[index]) return;
        if (now >= until[index]) { settle(index); return; }
        live = true;
        if (redraw) cell.dataset.g = GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
      });
      if (live) frame = requestAnimationFrame(draw);
    };
    const scramble = (index: number, ms: number) => {
      if (!LETTER.test(cells[index].textContent ?? "")) return;
      const end = performance.now() + ms;
      if (end > until[index]) until[index] = end;
      cells[index].dataset.g ||= GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
      if (!frame) frame = requestAnimationFrame(draw);
    };
    // A line restarts its count at its own first letter, so both lines resolve left to right together.
    const replay = () => {
      root.querySelectorAll<HTMLElement>("[data-line]").forEach((line) => {
        let order = 0;
        line.querySelectorAll<HTMLElement>(".zs-c").forEach((cell) => {
          const index = cells.indexOf(cell);
          if (LETTER.test(cell.textContent ?? "")) scramble(index, LOAD_BASE_MS + order++ * LOAD_STAGGER_MS);
        });
      });
    };

    const onOver = (event: PointerEvent) => {
      const cell = (event.target as HTMLElement).closest<HTMLElement>(".zs-c");
      const index = cell ? cells.indexOf(cell) : -1;
      // Chrome repeats pointerover on a letter whose glyph changes; only a new letter counts.
      if (index < 0 || index === hovered) return;
      hovered = index;
      for (let offset = -RIPPLE; offset <= RIPPLE; offset++) {
        const near = index + offset;
        if (near >= 0 && near < cells.length) scramble(near, 160 + Math.abs(offset) * 70);
      }
    };
    const onEnter = () => hero?.setAttribute("data-hot", "");
    const onLeave = () => { hovered = -1; hero?.removeAttribute("data-hot"); };
    const onFocus = () => { if (!until.some(Boolean)) replay(); };

    root.addEventListener("pointerover", onOver);
    root.addEventListener("pointerenter", onEnter);
    root.addEventListener("pointerleave", onLeave);
    const actions = root.parentElement;
    actions?.addEventListener("focusin", onFocus);
    replay();

    return () => {
      root.removeEventListener("pointerover", onOver);
      root.removeEventListener("pointerenter", onEnter);
      root.removeEventListener("pointerleave", onLeave);
      actions?.removeEventListener("focusin", onFocus);
      cancelAnimationFrame(frame);
      hero?.removeAttribute("data-hot");
      cells.forEach((_, index) => settle(index));
    };
  }, [paused]);

  return (
    <h1 ref={heading} className="zhero-title" id="hero-title" aria-label={label}>
      {lines.map(({ text, className }, lineIndex) => (
        <Fragment key={className}>
          {lineIndex ? " " : null}
          <span className={className} data-line aria-hidden="true">
            {text.split(" ").map((word, wordIndex) => (
              <Fragment key={wordIndex}>
                {wordIndex ? " " : null}
                {[...word].map((char, charIndex) => (
                  <span className="zs-c" key={charIndex}>{char}</span>
                ))}
              </Fragment>
            ))}
          </span>
        </Fragment>
      ))}
    </h1>
  );
}
