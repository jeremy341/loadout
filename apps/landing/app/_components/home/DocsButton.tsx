"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { useMotionPreference } from "../motion-preference";
import { setText } from "./set-text";

// The hero's docs button: a sheet of cut paper with two more sheets under it that fan out on hover, and a small terminal line
// under the label that types out a different command every few seconds. The words READ THE DOCS are the button's name;
// the terminal line is decoration (aria-hidden). With motion off the line shows the first command and never changes.
const LINES = ["$ man loadout", "$ cat guide.md", "$ ls guides/"];
const KEY_MS = 42;
const HOLD_MS = 2600;

export function DocsButton() {
  const { paused } = useMotionPreference();
  const line = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = line.current;
    if (!el) return;
    setText(el, LINES[0]);
    if (paused) return;
    let which = 0;
    let count = LINES[0].length;
    let timer = 0;
    const type = () => {
      count += 1;
      setText(el, LINES[which].slice(0, count));
      timer = window.setTimeout(count < LINES[which].length ? type : next, count < LINES[which].length ? KEY_MS : HOLD_MS);
    };
    const next = () => {
      which = (which + 1) % LINES.length;
      count = 0;
      setText(el, "");
      timer = window.setTimeout(type, 260);
    };
    timer = window.setTimeout(next, HOLD_MS + 1600);
    return () => window.clearTimeout(timer);
  }, [paused]);

  return (
    <Link className="btn hero-btn zdocs-btn zsheet" href="/docs/start">
      <span className="zdocs-label">READ THE DOCS</span>
      <span className="zdocs-line" aria-hidden="true">
        <span className="zdocs-sizer">{LINES.reduce((a, b) => (b.length > a.length ? b : a))}</span>
        <span className="zdocs-typed" ref={line}>{LINES[0]}</span>
      </span>
    </Link>
  );
}
