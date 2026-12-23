"use client";

import { createContext, useContext, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { hubTabsFor, type NavModel } from "./nav";
import SlidingPill from "./SlidingPill";

// The nav the layout built, handed down so a hub's tab strip can sit under the page's own head: one placement on every page, as on
// Review and Review settings, instead of above the head on the hubs and below it there.
const HubNav = createContext<NavModel | null>(null);

export function HubNavProvider({ nav, children }: { nav: NavModel; children: ReactNode }) {
  return <HubNav.Provider value={nav}>{children}</HubNav.Provider>;
}

// The tab strip of a hub's pages (nav.ts: Fulfilment, Moderation, Community). PageHeader draws it under the head, and the fulfilment
// desk's own heads do the same. The rail shows the hub once; these tabs move between its pages, each keeping its own address. Nothing
// renders outside a hub, for a viewer who sees only one of its pages, or outside the reviewer layout.
export default function HubTabs() {
  const nav = useContext(HubNav);
  const pathname = usePathname() ?? "/";
  const hub = nav ? hubTabsFor(pathname, nav) : null;
  if (!hub) return null;
  return (
    <nav className="hc-tabs hc-tabs-fill hc-tabs-wrap rv-hub-tabs" aria-label={hub.hub.label}>
      <SlidingPill id={`hub-${hub.hub.href}`} />
      {hub.tabs.map((tab) => (
        <Link key={tab.href} href={tab.href} className="hc-tab" aria-current={tab.href === hub.active ? "page" : undefined}>
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
