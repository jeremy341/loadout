"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type RefObject } from "react";
import { useDisplayPreferences } from "../display-preferences";
import { useScrollRetract } from "../useScrollRetract";
import { GUIDE_NOTES, guideHref } from "./guide-notes";

// Floating entry to the docs route, themed by the homepage tokens in home.css. Where it would sit on the content column it
// tucks below the edge while the page scrolls down, like the Accessibility tab. It is a folded page corner: it offers the
// guide for the section you are reading, fills along its bottom edge as you scroll, and, once, after a while, Orry nudges it.
const NUDGE_KEY = "loadout:guides-nudge";
const NUDGE_AFTER_MS = 22000;
const NUDGE_SHOWN_MS = 9000;

// Which guide-backed section is in the middle of the screen, or null between them.
function useSectionInView() {
  const [section, setSection] = useState<string | null>(null);
  useEffect(() => {
    const onEntry = (entry: IntersectionObserverEntry) => {
      const id = entry.target.id;
      setSection((now) => (entry.isIntersecting ? id : now === id ? null : now));
    };
    const seen = new IntersectionObserver((entries) => entries.forEach(onEntry), { rootMargin: "-45% 0px -45% 0px" });
    GUIDE_NOTES.map((item) => document.getElementById(item.section))
      .filter((el): el is HTMLElement => el !== null)
      .forEach((el) => seen.observe(el));
    return () => seen.disconnect();
  }, []);
  return section;
}

// How far down the page the reader is, from 0 to 1.
function scrollProgress() {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  return max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
}

// Writes the scroll progress to the bar's --p once per frame while the page scrolls.
function useScrollBar(barRef: RefObject<HTMLSpanElement | null>) {
  useEffect(() => {
    let frame = 0;
    const draw = () => {
      frame = 0;
      barRef.current?.style.setProperty("--p", String(scrollProgress()));
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(draw); };
    draw();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); if (frame) cancelAnimationFrame(frame); };
  }, [barRef]);
}

// Session storage can throw (private modes, blocked storage); then the nudge counts as already seen.
function nudgeSeen() {
  try { return window.sessionStorage.getItem(NUDGE_KEY) !== null; } catch { return true; }
}

function markNudgeSeen() {
  try { window.sessionStorage.setItem(NUDGE_KEY, "1"); return true; } catch { return false; }
}

// Orry's one nudge per session, shown after a while for a reader who has scrolled into the page.
function useGuidesNudge(hideMascot: boolean) {
  const [nudge, setNudge] = useState(false);
  useEffect(() => {
    if (hideMascot || nudgeSeen()) return;
    let hide = 0;
    const show = window.setTimeout(() => {
      if (window.scrollY < 200 || !markNudgeSeen()) return;
      setNudge(true);
      hide = window.setTimeout(() => setNudge(false), NUDGE_SHOWN_MS);
    }, NUDGE_AFTER_MS);
    return () => { window.clearTimeout(show); window.clearTimeout(hide); };
  }, [hideMascot]);
  return [nudge, setNudge] as const;
}

export function DocsTab({ count }: { count: number }) {
  const navRef = useRef<HTMLElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const [retracted, setRetracted] = useScrollRetract(navRef, "(max-width: 1420px)", true);
  const { hideMascot } = useDisplayPreferences();
  const section = useSectionInView();
  const [nudge, setNudge] = useGuidesNudge(hideMascot);
  useScrollBar(barRef);
  const note = GUIDE_NOTES.find((item) => item.section === section);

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
