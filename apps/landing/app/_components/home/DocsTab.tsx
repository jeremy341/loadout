"use client";

import Link from "next/link";
import { useRef } from "react";
import { useScrollRetract } from "../useScrollRetract";

// Floating entry to the docs route, themed by the homepage tokens in home.css. Where it would sit on the content column it
// tucks below the edge while the page scrolls down, like the Accessibility tab.
export function DocsTab() {
  const navRef = useRef<HTMLElement>(null);
  const [retracted, setRetracted] = useScrollRetract(navRef, "(max-width: 1420px)", true);
  return (
    <nav aria-label="Documentation shortcut" ref={navRef}>
    <Link className="docs-tab" href="/docs/start" aria-label="LOADOUT DOCS — open documentation" data-retracted={retracted} onFocus={() => setRetracted(false)}>
      LOADOUT DOCS
    </Link>
    </nav>
  );
}
