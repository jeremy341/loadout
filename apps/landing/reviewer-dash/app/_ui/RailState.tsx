"use client";

import Icon from "@hackclub/icons";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { isShipDesk } from "./nav";

// Where the owner's rail stands. The rail is docked beside the page on wide screens, either wide (icons and words) or narrow (icons only),
// and is a drawer over the page everywhere else: on a phone, and while a single review is open (see isShipDesk), so the verdict panel
// keeps its width. The choice between wide and narrow is remembered per person in localStorage; every read and write is in a
// try/catch, and with no storage the rail still works, wide, for the page view.
export type RailPref = "expanded" | "icons";

export const RAIL_PREF_KEY = "loadout-reviewer-rail";
export const RAIL_GROUPS_KEY = "loadout-reviewer-rail-groups";

export function readRailPref(): RailPref | null {
  try {
    const value = localStorage.getItem(RAIL_PREF_KEY);
    return value === "icons" || value === "expanded" ? value : null;
  } catch {
    return null;
  }
}

export function writeRailPref(pref: RailPref) {
  try {
    localStorage.setItem(RAIL_PREF_KEY, pref);
  } catch {
    // The choice still holds for this page view.
  }
}

export function readOpenGroups(): Record<string, boolean> {
  try {
    const raw = JSON.parse(localStorage.getItem(RAIL_GROUPS_KEY) ?? "{}") as unknown;
    if (!raw || typeof raw !== "object") return {};
    return Object.fromEntries(Object.entries(raw).filter(([, value]) => typeof value === "boolean")) as Record<string, boolean>;
  } catch {
    return {};
  }
}

export function writeOpenGroups(groups: Record<string, boolean>) {
  try {
    localStorage.setItem(RAIL_GROUPS_KEY, JSON.stringify(groups));
  } catch {
    // Same: the page view keeps the choice.
  }
}

interface RailContext {
  enabled: boolean;
  pref: RailPref;
  desk: boolean;
  // The rail is shown as icons beside the page: the person's choice, or because a ship is open.
  collapsed: boolean;
  // The drawer is the only way to see the words: a phone, or a ship is open.
  overlayOnly: boolean;
  overlayOpen: boolean;
  openOverlay: () => void;
  closeOverlay: () => void;
  togglePref: () => void;
}

const Ctx = createContext<RailContext | null>(null);

export function useRail(): RailContext {
  const value = useContext(Ctx);
  if (!value) throw new Error("useRail must be used inside RailProvider");
  return value;
}

const NARROW = "(max-width: 1023.98px)";

function subscribeNarrow(onChange: () => void) {
  const query = window.matchMedia(NARROW);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function RailProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const pathname = usePathname();
  const desk = isShipDesk(pathname);
  const narrow = useSyncExternalStore(subscribeNarrow, () => window.matchMedia(NARROW).matches, () => false);
  const [pref, setPref] = useState<RailPref>("expanded");
  const [overlayOpen, setOverlayOpen] = useState(false);
  // The first paint is wide (the server cannot read localStorage), then a stored "icons" is applied. Width changes are not animated
  // until after that, so the rail does not slide on every page load. A person who stored "icons" sees the wide rail for a moment.
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    const stored = readRailPref();
    if (stored) setPref(stored);
    setReady(true);
  }, []);

  // Navigating closes the drawer.
  useEffect(() => {
    setOverlayOpen(false);
  }, [pathname]);

  const togglePref = useCallback(() => {
    setPref((current) => {
      const next: RailPref = current === "expanded" ? "icons" : "expanded";
      writeRailPref(next);
      return next;
    });
  }, []);

  const overlayOnly = desk || narrow;
  const value = useMemo<RailContext>(
    () => ({
      enabled,
      pref,
      desk,
      collapsed: desk || pref === "icons",
      overlayOnly,
      overlayOpen,
      openOverlay: () => setOverlayOpen(true),
      closeOverlay: () => setOverlayOpen(false),
      togglePref,
    }),
    [enabled, pref, desk, overlayOnly, overlayOpen, togglePref],
  );

  if (!enabled) return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
  return (
    <Ctx.Provider value={value}>
      <div className="rv-frame" data-collapsed={value.collapsed ? "true" : "false"} data-desk={desk ? "true" : undefined} data-ready={ready ? "true" : undefined}>
        {children}
      </div>
    </Ctx.Provider>
  );
}

// The button at the left of the top bar. Docked on a wide page it collapses or expands the rail; where the drawer is the only way
// to read the words (a phone, a ship open) it opens the drawer.
export function RailToggle() {
  const rail = useRail();
  if (!rail.enabled) return null;
  const docked = !rail.overlayOnly;
  const label = docked ? (rail.pref === "expanded" ? "Collapse menu" : "Expand menu") : "Open menu";
  return (
    <button
      type="button"
      className="hc-btn hc-btn-ghost hc-btn-sm hc-btn-icon rv-rail-toggle"
      aria-label={label}
      aria-expanded={docked ? rail.pref === "expanded" : rail.overlayOpen}
      aria-controls={docked ? "rv-rail" : "rv-drawer"}
      onClick={() => (docked ? rail.togglePref() : rail.openOverlay())}
    >
      <Icon glyph="menu" size={20} aria-hidden />
    </button>
  );
}
