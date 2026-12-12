"use client";

import { useEffect, useState, type RefObject } from "react";

// A floating edge tab tucks away while the reader scrolls down, so it does not sit on the text, and comes back near the top,
// on scroll up, while it holds focus and while the Accessibility dialog is open. It only does this while `query` matches.
// `showAtEnd` also brings it back at the bottom of the page, for a tab that covers nothing there.
export function useScrollRetract(ref: RefObject<HTMLElement | null>, query: string, showAtEnd = false) {
  const [retracted, setRetracted] = useState(false);

  useEffect(() => {
    const narrow = window.matchMedia(query);
    const docsMain = document.querySelector<HTMLElement>(".docs-main");
    const scroller = docsMain ?? document.documentElement;
    const target: HTMLElement | Window = docsMain ?? window;
    const position = () => docsMain ? docsMain.scrollTop : window.scrollY;
    const atEnd = () => showAtEnd && position() + scroller.clientHeight >= scroller.scrollHeight - 4;
    const heldOpen = () => Boolean(ref.current?.contains(document.activeElement) || document.querySelector(".a11y-dialog[open]"));
    let last = position();
    let frame = 0;
    const updateForViewport = () => {
      last = position();
      setRetracted(narrow.matches && last > 120 && !heldOpen() && !atEnd());
    };
    const onScroll = () => {
      if (!narrow.matches || frame) return;
      frame = requestAnimationFrame(() => {
        const y = position();
        if (heldOpen() || y <= 120 || y < last - 4 || atEnd()) setRetracted(false);
        else if (y > last + 4) setRetracted(true);
        last = y;
        frame = 0;
      });
    };
    narrow.addEventListener("change", updateForViewport);
    window.addEventListener("resize", updateForViewport);
    target.addEventListener("scroll", onScroll, { passive: true });
    updateForViewport();
    return () => {
      narrow.removeEventListener("change", updateForViewport);
      window.removeEventListener("resize", updateForViewport);
      target.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [ref, query, showAtEnd]);

  return [retracted, setRetracted] as const;
}
