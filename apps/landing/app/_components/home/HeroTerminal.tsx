"use client";

import { useEffect, useRef } from "react";
import { useMotionPreference } from "../motion-preference";
import { setText } from "./set-text";

// A one-line terminal under the hero buttons that types the worked example from How it works: approved hours, Ore, and the
// planned prize that Ore would buy. The untyped rest of the line stays in the layout (hidden, not removed), so typing never
// moves anything. The full sentence is in the page for screen readers and shows at once with motion off or before the page
// has loaded. It types once, then the caret blinks a few times and stops. The typing writes to the DOM directly, not through
// React state, and puts the whole line back when it stops.
const START_MS = 1100; // after the headline has resolved
const KEY_MS = 34;

// The three spans the typing writes to, or null until all of them are in the page.
function spans(...refs: { current: HTMLSpanElement | null }[]) {
  const nodes = refs.map(ref => ref.current);
  return nodes.every(Boolean) ? (nodes as HTMLSpanElement[]) : null;
}

export function HeroTerminal({ text, spoken }: { text: string; spoken: string }) {
  const { paused } = useMotionPreference();
  const typed = useRef<HTMLSpanElement>(null);
  const rest = useRef<HTMLSpanElement>(null);
  const caret = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (paused) return;
    const parts = spans(typed, rest, caret);
    if (!parts) return;
    const [typedPart, restPart, caretPart] = parts;
    let count = 0;
    let timer = 0;
    const show = () => {
      setText(typedPart, text.slice(0, count));
      setText(restPart, text.slice(count));
      if (count >= text.length) caretPart.dataset.done = "";
    };
    const type = () => {
      count += 1;
      show();
      if (count < text.length) timer = window.setTimeout(type, KEY_MS);
    };
    delete caretPart.dataset.done;
    show();
    timer = window.setTimeout(type, START_MS);
    return () => {
      window.clearTimeout(timer);
      count = text.length;
      show();
    };
  }, [paused, text]);

  return (
    <p className="zhero-term">
      <span className="hs-sr">{spoken}</span>
      <span aria-hidden="true">
        <span className="zt-prompt">$ </span>
        <span ref={typed}>{text}</span>
        <span ref={caret} className="zt-caret" data-done="" />
        <span ref={rest} className="zt-rest" />
      </span>
    </p>
  );
}
