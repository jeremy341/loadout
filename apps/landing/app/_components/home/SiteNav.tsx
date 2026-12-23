"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { siteConfig } from "../../site-config";
import { RSVP_ENABLED, RSVP_URL } from "./rsvp-url";
import { Logo } from "./Logo";
import { ThemeSwitch, ThemeSwitchLabel } from "../ThemeSwitch";
import SlidingPill from "@/components/ui/SlidingPill";
import { AccessibilityLink } from "../Accessibility";

// The bar carries the in-page sections, as main does. DOCS is reached from the mobile
// menu and the floating docs tab, so it is not a bar link.
const sections = [
  ["TRACKS", "#tracks"],
  ["HOW IT WORKS", "#process"],
  ["PRIZES", "#shop"],
  ["FAQ", "#faq"],
] as const;
const sheetLinks = [...sections, ["DOCS", "/docs"]] as const;

// Docs live on their own route; in-page anchors stay plain links.
function NavLink({ href, onClick, here, children }: { href: string; onClick?: () => void; here?: boolean; children: React.ReactNode }) {
  return href.startsWith("/")
    ? <Link href={href} onClick={onClick}>{children}</Link>
    : <a href={href} onClick={onClick} aria-current={here ? "location" : undefined}>{children}</a>;
}

// The linked section crossing the reading line, two fifths down the window. Null in the hero and in sections the bar does not list.
function sectionInView() {
  const line = window.innerHeight * 0.4;
  const found = sections.find(([, href]) => {
    const box = document.getElementById(href.slice(1))?.getBoundingClientRect();
    return box ? box.top <= line && box.bottom > line : false;
  });
  return found?.[1] ?? null;
}

// Behaviour carried over from the pre-redesign nav: the bar hides while scrolling down
// past the first screen, returns on scroll up, and stays visible while the mobile menu
// or keyboard focus is inside it. Escape closes the menu and returns focus to its button.
// Off the homepage (the 404 page) `anchorBase="/"` turns the in-page anchors into links back to the homepage.
export function SiteNav({ anchorBase = "" }: { anchorBase?: string }) {
  const [hidden, setHidden] = useState(false);
  const [here, setHere] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  // One filled button per screen: while the page's own hero primary is in view, the nav RSVP is the quiet paper button.
  // The homepage opens on its hero, so the server render starts quiet there; elsewhere it starts filled.
  const [quietAction, setQuietAction] = useState(anchorBase === "");
  const toggle = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);

  useEffect(() => {
    const heroAction = header.current?.closest(".home")?.querySelector<HTMLElement>(".zhero .btn.pri");
    if (!heroAction) return;
    const observer = new IntersectionObserver(([entry]) => setQuietAction(Boolean(entry?.isIntersecting)));
    observer.observe(heroAction);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const nav = header.current;
    const home = nav?.closest<HTMLElement>(".home");
    if (!nav || !home) return;
    const reserveSpace = () => home.style.setProperty("--nav-clearance", `${nav.offsetHeight + 48}px`);
    reserveSpace();
    const observer = new ResizeObserver(reserveSpace);
    observer.observe(nav);
    return () => {
      observer.disconnect();
      home.style.removeProperty("--nav-clearance");
    };
  }, []);

  function selectDestination(href: string) {
    setOpen(false);
    requestAnimationFrame(() => {
      const section = document.getElementById(href.slice(1));
      const destination = section?.querySelector<HTMLElement>("h2") ?? section;
      destination?.setAttribute("tabindex", "-1");
      destination?.focus({ preventScroll: true });
    });
  }

  useEffect(() => {
    let last = window.scrollY;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        const y = window.scrollY;
        if (y > 120 && y > last + 4) setHidden(true);
        else if (y < last - 4 || y <= 120) setHidden(false);
        setHere(sectionInView());
        last = y;
        frame = 0;
      });
    };
    const onKey = (event: KeyboardEvent) => {
      if (document.querySelector(".a11y-dialog[open]")) return;
      if (event.key === "Escape" && document.getElementById("mobile-navigation")) {
        setOpen(false);
        toggle.current?.focus();
      }
    };
    onScroll(); // a reload or a hash link can open inside a section
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("keydown", onKey);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <header
      ref={header}
      className={`nav${hidden && !open && !focused ? " nav-hidden" : ""}`}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
    >
      <a className="logo" href={`${anchorBase}#top`} aria-label="LOADOUT home" onClick={() => setOpen(false)}>
        <Logo />
      </a>
      <div className="nav-links">
        <SlidingPill id="home-sections" items="a" selected='a[aria-current="location"]' className="nav-here" />
        {sections.map(([label, href]) => (
          <NavLink key={href} href={anchorBase + href} here={!anchorBase && here === href}>{label}</NavLink>
        ))}
      </div>
      <button
        ref={toggle}
        type="button"
        className="nav-toggle"
        aria-label={open ? "Close navigation" : "Open navigation"}
        aria-expanded={open}
        aria-controls={open ? "mobile-navigation" : undefined}
        onClick={() => setOpen(!open)}
      >
        <span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" />
      </button>
      <div className="nav-actions">
        <span className="lang" aria-hidden="true">◍ EN</span>
        <ThemeSwitch />
        <ThemeSwitchLabel className="tg">
          <span className="pxw mo" aria-hidden="true"><i className="b" /></span>
          <span className="pxw su" aria-hidden="true"><i className="a" /></span>
        </ThemeSwitchLabel>
        {siteConfig.loginUrl && <a href={siteConfig.loginUrl}>LOGIN</a>}
        <a className={`btn pri${quietAction ? " nav-action-quiet" : ""}`} href={RSVP_URL}>{RSVP_ENABLED ? "RSVP NOW" : "EXPLORE TRACKS"}</a>
      </div>
      {open && (
        <nav className="nav-sheet" id="mobile-navigation" aria-label="Mobile navigation">
          {sheetLinks.map(([label, href]) => (
            <NavLink key={href} href={href.startsWith("#") ? anchorBase + href : href} onClick={() => { if (!anchorBase && href.startsWith("#")) selectDestination(href); else setOpen(false); }}>
              {label}<span aria-hidden="true">→</span>
            </NavLink>
          ))}
          <AccessibilityLink className="nav-accessibility-link">
            ACCESSIBILITY<span aria-hidden="true">→</span>
          </AccessibilityLink>
        </nav>
      )}
    </header>
  );
}
