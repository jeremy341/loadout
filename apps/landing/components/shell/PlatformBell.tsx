"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { unreadCountAction } from "@/app/(platform)/dashboard/(shell)/notifications/actions";
import { NOTIFICATIONS_HREF } from "@/lib/platform/nav";
import "@/app/_components/platform/notifications.css";

// How many notifications are unread. Read on the server once per page you land on (no polling). Opening the Notifications page marks
// nothing by itself, so the number updates on the next page; the page says when it changed the count (Mark all read), so the number does
// not wait. A failed read keeps the old number. The sidebar reads it once for both bells (the rail's and the phone bar's).
export function useUnread(): number {
  const pathname = usePathname();
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let live = true;
    const read = () => unreadCountAction().then((count) => { if (live) setUnread(count); }, () => {});
    void read();
    window.addEventListener("pf-unread-changed", read);
    return () => { live = false; window.removeEventListener("pf-unread-changed", read); };
  }, [pathname]);

  return unread;
}

// The notifications bell: a link to the Notifications page, with the unread count on it when there is one.
export function PlatformBell({ unread }: Readonly<{ unread: number }>) {
  const pathname = usePathname();

  return (
    <Link
      className="pf-profile-slot pf-bell"
      href={NOTIFICATIONS_HREF}
      aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
      aria-current={pathname === NOTIFICATIONS_HREF ? "page" : undefined}
    >
      {/* Seven dots across, like the pixel moon and sun of the theme switch. */}
      <svg viewBox="0 0 7 8" width="14" height="16" aria-hidden="true" focusable="false" shapeRendering="crispEdges">
        <rect x="3" y="0" width="1" height="1" />
        <rect x="2" y="1" width="3" height="1" />
        <rect x="1" y="2" width="5" height="3" />
        <rect x="0" y="5" width="7" height="1" />
        <rect x="3" y="7" width="1" height="1" />
      </svg>
      {unread > 0 ? <span className="pf-unread" aria-hidden="true">{unread > 99 ? "99+" : unread}</span> : null}
    </Link>
  );
}
