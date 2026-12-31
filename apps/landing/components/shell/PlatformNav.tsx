"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId } from "react";
import { PixelSprite } from "@/app/_components/platform/PixelSprite";
import { isLinkCurrent, PHONE_LINKS, type NavGroup } from "@/lib/platform/nav";

const inBar = (href: string) => PHONE_LINKS.some((link) => link.href === href);

// The sidebar links in their three labelled groups, each with a pixel sprite. The current link has aria-current and one signal, an ink
// fill (shell.css). Under 900px the More sheet shows the same groups without the links the bottom bar already has (data-bar).
// `current` marks a link by its address instead of the page's own. Following a link tells the sheet to close.
export function PlatformNav({ groups, current, onNavigate }: Readonly<{ groups: readonly NavGroup[]; current?: string; onNavigate?: () => void }>) {
  const pathname = usePathname();
  const id = useId();
  return (
    <nav aria-label="Participant" className="pf-tabs">
      {groups.map((group) => (
        <div key={group.label} className="pf-tabs-group" data-bar={group.links.every((link) => inBar(link.href)) || undefined}>
          <p className="pf-tabs-label" id={`${id}-${group.label}`}>{group.label}</p>
          <ul aria-labelledby={`${id}-${group.label}`}>
            {group.links.map((link) => (
              <li key={link.href} data-bar={inBar(link.href) || undefined}>
                <Link href={link.href} aria-current={(current ? link.href === current : isLinkCurrent(pathname, link.href)) ? "page" : undefined} onClick={onNavigate}>
                  <PixelSprite name={link.sprite} className="pf-nav-sprite" />
                  <span>{link.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
