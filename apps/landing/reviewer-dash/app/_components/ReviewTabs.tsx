"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CountBadge, Icon } from "@/reviewer-dash/app/_ui/ui";
import { ENDING_SCORE_SHOWN } from "@/reviewer-dash/lib/endingScore";
import SlidingPill from "@/reviewer-dash/app/_ui/SlidingPill";

export function ReviewTabs({
  isSuper,
  canSpotCheck,
  canFraudReview,
  fraudOnly,
  pending,
  spotCheckCount,
  proposedBanCount,
  queues,
  queueScope,
}: {
  isSuper: boolean;
  /** Owners and final reviewers (second_pass) work the Spot check queue. */
  canSpotCheck: boolean;
  canFraudReview: boolean;
  fraudOnly: boolean;
  pending?: number;
  spotCheckCount?: number;
  proposedBanCount?: number;
  /** Ships waiting per queue, for a viewer who can open both. The Needs review badge follows the queue the page lists. */
  queues?: { software: number; hardware: number };
  /** The queue the badge counts when the viewer is limited to one. */
  queueScope?: "software" | "hardware" | "both";
}) {
  const pathname = usePathname();
  const strip = useRef<HTMLElement>(null);
  const kind = useSearchParams().get("kind") === "hardware" ? "hardware" : "software";
  const pendingLabel = queues
    ? `${queues[kind]} ${kind} ships waiting for first review. ${queues.software + queues.hardware} across both queues`
    : pending !== undefined && queueScope && queueScope !== "both"
      ? `${pending} ${queueScope} ships waiting for first review`
      : undefined;
  // The daily queues sit in the strip; the pages opened now and then are listed under More, in the order of `more`.
  // A fraud reviewer sees the Fraud reviews tab and nothing else.
  const tabs: { href: string; label: string; count?: number; title?: string }[] = fraudOnly
    ? []
    : [
        { href: "/review/my-desk", label: "My desk" },
        { href: "/review", label: "Needs review", count: queues ? queues[kind] : pending, title: pendingLabel },
        { href: "/review/reviewed", label: "Reviewed" },
      ];
  const more: { href: string; label: string }[] = fraudOnly
    ? []
    : [
        { href: "/review/stats", label: "Stats" },
        ...(ENDING_SCORE_SHOWN ? [{ href: "/review/ending-score", label: "Ending score" }] : []),
      ];
  if (canFraudReview) {
    // Ships with an AI-usage or double-dip flag.
    tabs.push({ href: "/review/fraud-reviews", label: "Fraud reviews" });
  }
  if (isSuper) {
    tabs.push({ href: "/review/proposed-bans", label: "Proposed bans", count: proposedBanCount, title: proposedBanCount === undefined ? undefined : `${proposedBanCount} ban proposals waiting for a decision` });
  }
  if (canSpotCheck) {
    tabs.push({ href: "/review/spot-check", label: "Spot check", count: spotCheckCount, title: spotCheckCount === undefined ? undefined : `${spotCheckCount} ships waiting for a final review in the queues you can open` });
  }
  if (isSuper) {
    more.push({ href: "/review/log", label: "Review log" });
  }
  // The guidelines gate only fires once per guidelines version, so this is
  // the way back in for anyone who skipped or wants a refresher.
  if (!fraudOnly) more.push({ href: "/review/guidelines", label: "Guidelines" });

  // The notes view is part of the Review log.
  const active = activeTab(pathname?.replace(/\/review\/audit(?=\/|$)/, "/review/log") ?? null, [...tabs, ...more].map((t) => t.href));

  // On a phone the strip is one scrolling row: bring the current tab into it, without moving the page.
  useEffect(() => {
    const nav = strip.current;
    const current = nav?.querySelector<HTMLElement>("[aria-current]");
    if (!nav || !current) return;
    const box = current.getBoundingClientRect();
    nav.scrollLeft += box.left - nav.getBoundingClientRect().left - (nav.clientWidth - box.width) / 2;
  }, [pathname]);

  return (
    <nav ref={strip} className="hc-tabs hc-tabs-fill hc-tabs-wrap rv-review-tabs mb-6" aria-label="Review sections">
      <SlidingPill id="review-sections" selected=".hc-tab[aria-current]" />
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} className="hc-tab gap-2" aria-current={t.href === active ? "page" : undefined} title={t.title}>
          {t.label}
          {t.count ? <CountBadge>{t.count}</CountBadge> : null}
          {t.title && t.count ? <span className="sr-only">{t.title}</span> : null}
        </Link>
      ))}
      {more.length > 0 ? <MoreTabs key={pathname} items={more} active={active} /> : null}
    </nav>
  );
}

// A button that shows a short list of links. It is keyed by the path, so arriving on a page closes it.
function MoreTabs({ items, active }: Readonly<{ items: { href: string; label: string }[]; active: string | undefined }>) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const current = items.find((item) => item.href === active);

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div ref={box} className="rv-more">
      <button ref={button} type="button" className="hc-tab gap-2" aria-expanded={open} aria-current={current ? "true" : undefined} onClick={() => setOpen(!open)}>
        {current?.label ?? "More"}
        <Icon glyph="down-caret" size={16} />
      </button>
      {open ? (
        <ul className="hc-select-menu hc-rv-floating rv-more-menu">
          {items.map((item) => (
            <li key={item.href}>
              <Link href={item.href} className="hc-select-option" aria-current={item.href === active ? "page" : undefined} onClick={() => setOpen(false)}>
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * The tab a path belongs to. Sub-pages of a tab (/review/reviewed/anything) keep it current; the bare /review tab also owns the
 * project detail pages (/review/123) but nothing else under it, so /review/pay or /review/macros highlight no tab.
 */
export function activeTab(pathname: string | null, hrefs: string[]): string | undefined {
  if (!pathname) return undefined;
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  let best: string | undefined;
  for (const href of hrefs) {
    const matches =
      href === "/review"
        ? path === href || /^\/review\/\d+(\/|$)/.test(path)
        : path === href || path.startsWith(`${href}/`);
    if (matches && (!best || href.length > best.length)) best = href;
  }
  return best;
}
