"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { ACCOUNT_MENU, LEDGER_HREF, SIDEBAR_GROUPS, SIDEBAR_LINKS } from "@/lib/platform/nav";
import { PlatformAccountLinks, PlatformAccountMenu } from "./PlatformAccountMenu";
import { PlatformBell, useUnread } from "./PlatformBell";
import { PlatformNav } from "./PlatformNav";
import { PlatformTabBar } from "./PlatformTabBar";
import { PlatformThemeToggle } from "@/app/_components/platform/PlatformThemeToggle";
import { useDocsOrigin } from "@/app/docs/docs-origin";

const DESKTOP = "(min-width: 900px)";
// What the open sheet covers. All of it is inert until the sheet closes.
const BEHIND = "#platform-main, .pf-strip, .pf-tabbar";
const setBehind = (inert: boolean) => document.querySelectorAll(BEHIND).forEach((element) => element.toggleAttribute("inert", inert));

// Ore is on every page: the confirmed amount, linking to the ledger. The title says what is still pending.
function OreLink({ ore, title }: Readonly<{ ore: number; title: string }>) {
  // The figure names only the confirmed balance; the pending amount must be in the link's accessible name too.
  const pending = title.match(/([\d,]+) pending/)?.[1];
  return (
    <Link
      className="pf-ore"
      href={LEDGER_HREF}
      title={title}
      aria-label={`${ore.toLocaleString("en-GB")} Ore confirmed, ${pending ? `${pending} pending` : "none pending"}.`}
    >
      <Image className="pf-ore-icon" src="/loadout/sprites/ore.png" alt="" width={32} height={32} unoptimized />
      <span className="pf-ore-value">{ore.toLocaleString("en-GB")}</span>
    </Link>
  );
}

// The participant navigation. From 900px up it is a flush rail that is always there: the wordmark, the grouped links, the depth box and a
// foot with the account menu, notifications, Ore and the theme switch. Below 900px there is a slim top bar (wordmark, Ore, bell) and a
// bottom bar of five; its More button opens the same element as a sheet with the links the bar does not have, the account links and the
// theme switch. While the sheet is open everything behind it is inert, Tab stays inside, Escape or the Close button or a press on the
// scrim closes it, and focus goes back to More.
export function PlatformSidebar({ ore, oreTitle, handle, avatar = null, docs, core, current }: Readonly<{ ore: number; oreTitle: string; handle: string | null; avatar?: string | null; docs?: ReactNode; core?: ReactNode; current?: string }>) {
  const [open, setOpen] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  const side = useRef<HTMLElement>(null);
  const id = useId();
  const unread = useUnread();
  // In the documentation the logo goes back to where the reader came from: the homepage, or else the projects list.
  const docsOrigin = useDocsOrigin();
  const brandHref = docs && docsOrigin === "home" ? "/" : "/dashboard";
  // The docs list takes the place of the groups, so there the account links keep Orders.
  const accountLinks = docs ? ACCOUNT_MENU : ACCOUNT_MENU.filter((item) => !SIDEBAR_LINKS.some((link) => link.href === item.href));

  const close = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    // The bottom bar is inert while the sheet is open, and an inert button cannot take focus, so release it first.
    setBehind(false);
    if (restoreFocus) more.current?.focus();
  }, []);
  const closeOnLink = (event: MouseEvent) => {
    if ((event.target as HTMLElement).closest("a[href]")) close(false);
  };

  // Open: the page behind is inert and focus moves into the sheet. A wide window never has an open sheet.
  useEffect(() => {
    if (!open) return;
    setBehind(true);
    side.current?.querySelector<HTMLElement>(".pf-side-close")?.focus();
    const media = window.matchMedia(DESKTOP);
    const widen = () => {
      if (media.matches) setOpen(false);
    };
    media.addEventListener("change", widen);
    return () => {
      setBehind(false);
      media.removeEventListener("change", widen);
    };
  }, [open]);

  const keys = (event: KeyboardEvent<HTMLElement>) => {
    if (!open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      close(true);
      return;
    }
    if (event.key !== "Tab") return;
    const items = Array.from(side.current?.querySelectorAll<HTMLElement>("a[href], button:not(:disabled)") ?? []).filter((item) => item.offsetParent !== null);
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <>
      <div className="pf-strip">
        <Link className="pf-brand" href={brandHref}><span className="lg-text">LOADOUT</span></Link>
        <div className="pf-strip-end">
          <OreLink ore={ore} title={oreTitle} />
          <PlatformBell unread={unread} />
        </div>
      </div>
      <div className="pf-scrim" data-open={open} aria-hidden="true" onClick={() => close(true)} />
      <aside ref={side} id={id} className="pf-side" data-open={open} aria-label="Site" onKeyDown={keys}>
        <div className="pf-side-head">
          <Link className="pf-brand" href={brandHref} onClick={() => close(false)}><span className="lg-text">LOADOUT</span></Link>
          <button type="button" className="pf-btn pf-side-close" onClick={() => close(true)}>Close</button>
        </div>
        <div className="pf-side-scroll">
          {docs ? (
            // On the documentation pages the docs sections take the place of the participant links. A link followed in here closes the sheet.
            <div className="pf-side-docs" onClick={closeOnLink}>{docs}</div>
          ) : (
            <PlatformNav groups={SIDEBAR_GROUPS} current={current} onNavigate={() => close(false)} />
          )}
          {core ? (
            // Takes only the room the links leave (core-box.css). Following it closes the sheet.
            <div className="pf-corebox-slot" onClick={closeOnLink}>{core}</div>
          ) : null}
          <PlatformAccountLinks links={accountLinks} onNavigate={() => close(false)} />
        </div>
        <div className="pf-side-foot">
          <div className="pf-side-row">
            <PlatformAccountMenu handle={handle} avatar={avatar} />
            <PlatformBell unread={unread} />
          </div>
          <div className="pf-side-row">
            <OreLink ore={ore} title={oreTitle} />
            <PlatformThemeToggle className="pf-side-theme" showLabel />
          </div>
        </div>
      </aside>
      <PlatformTabBar current={current} open={open} sheetId={id} moreRef={more} onMore={() => setOpen(true)} />
    </>
  );
}
