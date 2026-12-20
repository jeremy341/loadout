"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useDisplayPreferences } from "../display-preferences";
import { useScrollRetract } from "../useScrollRetract";
import { GUIDE_NOTES, guideHref } from "./guide-notes";

// Floating entry to the docs route, themed by the homepage tokens in home.css. Where it would sit on the content column it
// tucks below the edge while the page scrolls down, like the Accessibility tab. It is a folded page corner: it offers the
// guide for the section you are reading, fills along its bottom edge as you scroll, and, once, after a while, Orry nudges it.
const NUDGE_KEY = "loadout:guides-nudge";
const NUDGE_AFTER_MS = 22000;
const NUDGE_SHOWN_MS = 9000;

export function DocsTab({ count }: { count: number }) {
  const navRef = useRef<HTMLElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const [retracted, setRetracted] = useScrollRetract(navRef, "(max-width: 1420px)", true);
  const [section, setSection] = useState<string | null>(null);
  const [nudge, setNudge] = useState(false);
  const { hideMascot } = useDisplayPreferences();
  const note = GUIDE_NOTES.find((item) => item.section === section);

  useEffect(() => {
    const seen = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) setSection(entry.target.id);
        else setSection((now) => (now === entry.target.id ? null : now));
      }
    }, { rootMargin: "-45% 0px -45% 0px" });
    for (const item of GUIDE_NOTES) {
      const el = document.getElementById(item.section);
      if (el) seen.observe(el);
    }
    return () => seen.disconnect();
  }, []);

  useEffect(() => {
    let frame = 0;
    const draw = () => {
      frame = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      barRef.current?.style.setProperty("--p", String(max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0));
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(draw); };
    draw();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); if (frame) cancelAnimationFrame(frame); };
  }, []);

  useEffect(() => {
    if (hideMascot) return;
    try { if (window.sessionStorage.getItem(NUDGE_KEY)) return; } catch { return; }
    let hide = 0;
    const show = window.setTimeout(() => {
      if (window.scrollY < 200) return;
      try { window.sessionStorage.setItem(NUDGE_KEY, "1"); } catch { return; }
      setNudge(true);
      hide = window.setTimeout(() => setNudge(false), NUDGE_SHOWN_MS);
    }, NUDGE_AFTER_MS);
    return () => { window.clearTimeout(show); window.clearTimeout(hide); };
  }, [hideMascot]);

  const sub = note ? `${note.guide} →` : `${count} guides →`;
  return (
    <nav aria-label="Documentation shortcut" ref={navRef}>
      <Link className="docs-tab" href={note ? guideHref(note) : "/docs/start"} aria-label={`LOADOUT DOCS, ${sub.replace(" →", "")} — open documentation`} data-retracted={retracted} onFocus={() => { setRetracted(false); setNudge(false); }} onPointerEnter={() => setNudge(false)}>
        <span className="docs-tab-top">LOADOUT DOCS</span>
        <span className="docs-tab-sub" aria-hidden="true">{sub}</span>
        <span className="docs-tab-bar" ref={barRef} aria-hidden="true" />
      </Link>
      {nudge && !retracted ? <span className="docs-tab-nudge" aria-hidden="true"><b>Orry:</b> stuck? The guides have it.</span> : null}
    </nav>
  );
}
