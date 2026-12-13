"use client";

import { useEffect, useRef } from "react";

// The Marker pass (.ulpi/design/mine-marker-pass.md): one depth-marker band sweeps down the homepage on the first load in
// a tab. The pre-paint script (entrance-script.ts) decides whether it plays and sets html[data-entering="1"]; the CSS in
// mine-entrance.css draws and moves the band, so it runs before hydration and never waits for it. The script also starts
// the failsafe timer. This component ends the sweep early on the band's animationend, when the page is restored from the
// back/forward cache, and when the homepage unmounts mid-sweep. The element is decoration: aria-hidden, no pointer
// events, never focusable.

export function MineEntrance() {
  const band = useRef<HTMLElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    const node = band.current;
    const end = () => { delete root.dataset.entering; };
    const onPageShow = (event: PageTransitionEvent) => { if (event.persisted) end(); };
    window.addEventListener("pageshow", onPageShow);
    if (root.dataset.entering === "1") node?.addEventListener("animationend", end, { once: true });
    return () => {
      window.removeEventListener("pageshow", onPageShow);
      node?.removeEventListener("animationend", end);
      // A real unmount (leaving the homepage mid-sweep) ends it, so a later visit in the tab cannot replay it.
      // React's development double run keeps the node in the page, so it does not cut the sweep short.
      window.setTimeout(() => { if (!node?.isConnected) end(); }, 0);
    };
  }, []);

  return (
    <div className="mine-pass" aria-hidden="true">
      <i ref={band} className="mine-pass-band" />
    </div>
  );
}
