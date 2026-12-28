"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Ref } from "react";
import { PixelSprite } from "@/app/_components/platform/PixelSprite";
import { currentLink, PHONE_LINKS } from "@/lib/platform/nav";

// The bottom bar under 900px: four places and More, which opens the sheet with everything else. The current place has the same ink fill
// as in the rail. More is filled on a page that only the sheet leads to.
export function PlatformTabBar({ current, open, sheetId, moreRef, onMore }: Readonly<{ current?: string; open: boolean; sheetId: string; moreRef: Ref<HTMLButtonElement>; onMore: () => void }>) {
  const pathname = usePathname();
  const here = current ?? currentLink(pathname)?.href;
  return (
    <nav className="pf-tabbar" aria-label="Main">
      {PHONE_LINKS.map((link) => (
        <Link key={link.href} className="pf-tabbar-item" href={link.href} aria-current={link.href === here ? "page" : undefined}>
          <PixelSprite name={link.sprite} className="pf-nav-sprite" />
          <span>{link.label}</span>
        </Link>
      ))}
      <button
        ref={moreRef}
        type="button"
        className="pf-tabbar-item"
        data-current={PHONE_LINKS.some((link) => link.href === here) ? undefined : "true"}
        aria-expanded={open}
        aria-controls={sheetId}
        onClick={onMore}
      >
        <PixelSprite name="list" className="pf-nav-sprite" />
        <span>More</span>
      </button>
    </nav>
  );
}
