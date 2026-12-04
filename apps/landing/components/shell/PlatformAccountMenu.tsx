"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { ACCOUNT_MENU } from "@/lib/platform/nav";
import "@/app/_components/platform/account-signout.css";
import "@/app/_components/platform/profile.css";


// The account control at the top right: one square button with the builder's Slack picture (the user icon when there is none, or
// when it fails to load). The handle is in the button's name, not on screen. It opens, downward, a small panel with Profile, Ledger, Notifications, Orders, Referrals and Settings (the bell beside it carries the unread count). A disclosure, not an ARIA menu:
// the links are ordinary links in Tab order. Escape closes it and returns focus to the button; so do a press outside and
// Tab leaving the control; following a link closes it.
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
          <img className="pf-account-avatar" src={avatar} alt="" width={36} height={36} decoding="async" referrerPolicy="no-referrer" onError={() => setBroken(avatar)} />
        ) : (
          <svg viewBox="0 0 16 16" width="24" height="24" aria-hidden="true" focusable="false" shapeRendering="crispEdges">
            <rect x="5" y="2" width="6" height="6" />
            <rect x="3" y="9" width="10" height="5" />
          </svg>
        )}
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
            {/* A plain form post: it works without script, and the route checks the request came from this site. */}
            <form className="pf-signout" method="post" action="/api/auth/signout">
              <button type="submit">Sign out</button>
            </form>
          </li>
        </ul>
      </nav>
    </div>
  );
}
