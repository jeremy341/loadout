"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import Icon from "@hackclub/icons";
import SlidingPill from "./SlidingPill";
import { glyphStyle } from "./glyphs";
import { activeNavHref, type NavItem, type NavModel } from "./nav";

// A count says what it counts: the label is the tooltip, the words a screen reader hears, and (inside the menu, where there is room and
// no hover on a phone) a line of small text under the link.
function NavLink({ item, count, label, active }: { item: NavItem; count?: number; label?: string; active: boolean }) {
  const shown = count !== undefined && count > 0;
  return (
    <Link href={item.href} className="hc-nav-link" data-active={active ? true : undefined} aria-current={active ? "page" : undefined}>
      <Icon glyph={item.glyph} size={20} style={glyphStyle(item.glyph)} aria-hidden />
      <span className="rv-nav-word">{item.label}</span>
      {shown && <span className="hc-nav-count" title={label} aria-hidden={label ? true : undefined}>{count}</span>}
      {shown && label && <span className="sr-only">{label}</span>}
      {shown && label && <span className="hc-nav-count-note" aria-hidden>{label}</span>}
    </Link>
  );
}

// The same links in one menu, for a narrow screen.
function Menu({ items, counts, countLabels, activeHref }: { items: NavItem[]; counts: Record<string, number>; countLabels: Record<string, string>; activeHref: string | null }) {
  const pathname = usePathname();
  const ref = useRef<HTMLDetailsElement>(null);
  const active = items.some((item) => item.href === activeHref);
  const total = items.reduce((sum, item) => sum + (counts[item.href] ?? 0), 0);

  // Close on navigation, outside click and Escape.
  useEffect(() => {
    ref.current?.removeAttribute("open");
  }, [pathname]);
  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) ref.current.removeAttribute("open");
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") ref.current?.removeAttribute("open");
    }
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <details ref={ref} className="hc-nav-menu rv-bar-menu" data-active={active ? true : undefined}>
      <summary className="hc-nav-link">
        <Icon glyph="menu" size={20} aria-hidden />
        <span className="rv-bar-menu-word">Menu</span>
        {total > 0 && (
          <span className="hc-nav-count" title={items.filter((item) => counts[item.href]).map((item) => countLabels[item.href]).filter(Boolean).join(". ") || undefined}>
            {total}
          </span>
        )}
        <Icon glyph="down-caret" size={16} aria-hidden />
      </summary>
      <div className="hc-nav-menu-panel hc-nav-mega">
        <ul>
          {items.map((item) => (
            <li key={item.href}>
              <NavLink item={item} count={counts[item.href]} label={countLabels[item.href]} active={item.href === activeHref} />
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}

// The slim bar for everyone who is not an owner: one to five links. A role with one link shows it at every width. With more, the links
// sit in the bar from 1024px (up to three) or 1280px (four or five) and fold into one Menu below that, so the bar stays on one row.
export default function TopNav({ nav, counts, countLabels = {} }: { nav: NavModel; counts: Record<string, number>; countLabels?: Record<string, string> }) {
  const activeHref = activeNavHref(usePathname(), nav, useSearchParams());
  return (
    <nav aria-label="Reviewer site" className="rv-bar" data-count={nav.primary.length}>
      <div className="rv-bar-links">
        <SlidingPill id="top-nav" items=".hc-nav-link" className="rv-bar-pill" />
        {nav.primary.map((item) => (
          <NavLink key={item.href} item={item} count={counts[item.href]} label={countLabels[item.href]} active={item.href === activeHref} />
        ))}
      </div>
      <Menu items={nav.primary} counts={counts} countLabels={countLabels} activeHref={activeHref} />
    </nav>
  );
}
