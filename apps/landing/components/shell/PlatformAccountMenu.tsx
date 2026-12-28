"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { ACCOUNT_MENU, type NavItem } from "@/lib/platform/nav";
import "@/app/_components/platform/account-signout.css";
import "@/app/_components/platform/profile.css";

// The account control at the foot of the rail: the builder's Slack picture (the user icon when there is none, or when it fails to load)
// and handle in one button. It opens a small panel beside the rail with Profile, Ledger, Notifications, Orders, Referrals, Settings and Sign out.
// A disclosure, not an ARIA menu: the links are ordinary links in Tab order. Escape closes it and returns focus to the button; so do a
// press outside and Tab leaving the control; following a link closes it. On a phone the same links are a list in the More sheet
// (PlatformAccountLinks), so there is no menu inside a menu.
export function PlatformAccountMenu({ handle = null, avatar = null, onNavigate }: Readonly<{ handle?: string | null; avatar?: string | null; onNavigate?: () => void }>) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [broken, setBroken] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const onAccountPage = ACCOUNT_MENU.some((link) => pathname === link.href);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  const toggle = () => setOpen(!open);

  return (
    <div
      className="pf-account"
      ref={root}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.stopPropagation();
          setOpen(false);
          button.current?.focus();
        }
      }}
      onBlur={(event) => {
        if (open && !root.current?.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        className="pf-profile-slot pf-account-button"
        data-current={onAccountPage ? "true" : undefined}
        aria-label={handle ? `Account, ${handle}` : "Account"}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={toggle}
      >
        {avatar && broken !== avatar ? (
          // The picture is a Slack address already checked against the allowed hosts (lib/platform/avatar.ts).
          // eslint-disable-next-line @next/next/no-img-element
          <img className="pf-account-avatar" src={avatar} alt="" width={32} height={32} decoding="async" referrerPolicy="no-referrer" onError={() => setBroken(avatar)} />
        ) : (
          <svg viewBox="0 0 16 16" width="32" height="32" aria-hidden="true" focusable="false" shapeRendering="crispEdges">
            <rect x="5" y="3" width="6" height="6" />
            <rect x="3" y="10" width="10" height="6" />
          </svg>
        )}
        <span className="pf-account-name">{handle ?? "Account"}</span>
      </button>
      <nav className="pf-account-menu" id={panelId} aria-label="Account" hidden={!open}>
        <ul>
          {ACCOUNT_MENU.map((link) => (
            <li key={link.href}>
              <Link href={link.href} aria-current={pathname === link.href ? "page" : undefined} onClick={() => {
                setOpen(false);
                onNavigate?.();
              }}>
                {link.label}
              </Link>
            </li>
          ))}
          <li>
            <SignOut />
          </li>
        </ul>
      </nav>
    </div>
  );
}

function SignOut() {
  // A plain form post: it works without script, and the route checks the request came from this site.
  return (
    <form className="pf-signout" method="post" action="/api/auth/signout">
      <button type="submit">Sign out</button>
    </form>
  );
}

// The account links as a plain list, for the More sheet. `links` leaves out what the sheet already shows.
export function PlatformAccountLinks({ links, onNavigate }: Readonly<{ links: readonly NavItem[]; onNavigate: () => void }>) {
  const pathname = usePathname();
  return (
    <nav className="pf-tabs pf-side-you" aria-label="Account">
      <p className="pf-tabs-label" aria-hidden="true">You</p>
      <ul>
        {links.map((link) => (
          <li key={link.href}>
            <Link href={link.href} aria-current={pathname === link.href ? "page" : undefined} onClick={onNavigate}>{link.label}</Link>
          </li>
        ))}
        <li><SignOut /></li>
      </ul>
    </nav>
  );
}
