"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isLinkCurrent, type NavItem } from "@/lib/platform/nav";
import SlidingPill from "@/components/ui/SlidingPill";

// The six sidebar links as one plain list, no headings. The current link has aria-current and one signal (a background and heavier
// weight, no bar and no marker). Under 900px the drawer shows the same list. Following a link tells the drawer to close.
export function PlatformNav({ links, onNavigate }: Readonly<{ links: readonly NavItem[]; onNavigate?: () => void }>) {
  const pathname = usePathname();
  return (
    <nav aria-label="Participant" className="pf-tabs">
      <SlidingPill id="platform-side" items="a" selected='a[aria-current="page"]' className="pf-side-mark" />
      <ul>
        {links.map((link) => (
          <li key={link.href}>
            <Link href={link.href} aria-current={isLinkCurrent(pathname, link.href) ? "page" : undefined} onClick={onNavigate}>
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
