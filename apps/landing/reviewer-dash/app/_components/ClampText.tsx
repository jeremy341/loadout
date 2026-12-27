"use client";

import { useEffect, useRef, useState } from "react";

// Long writing from a builder shows its first lines and opens on request, so one long description cannot push the evidence off the screen.
export function ClampText({ label, children }: Readonly<{ label: string; children: React.ReactNode }>) {
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open || !box.current || !inner.current) return;
    // The observer can still fire once as the page is left.
    const measure = () => box.current && setLong(box.current.scrollHeight > box.current.clientHeight + 1);
    const watch = new ResizeObserver(measure);
    watch.observe(box.current);
    watch.observe(inner.current);
    return () => watch.disconnect();
  }, [open]);

  return (
    <div className="min-w-0">
      {/* A link further down opens the text when it takes focus, so keyboard users never land on something clipped. */}
      <div ref={box} className="rv-clamp" data-open={open || undefined} data-long={(long && !open) || undefined} onFocus={() => long && setOpen(true)}>
        <div ref={inner}>{children}</div>
      </div>
      {long ? (
        <button type="button" className="hc-link mt-1 text-sm" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Show less" : "Show more"}
          <span className="sr-only"> of the {label}</span>
        </button>
      ) : null}
    </div>
  );
}
