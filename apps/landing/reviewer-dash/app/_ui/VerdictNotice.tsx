"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { VerdictNotice as Notice } from "@/reviewer-dash/lib/verdictLeave";
import { Button } from "@/reviewer-dash/app/_ui/ui";

// What happened to a verdict after its ship's screen was left. The form that sent it is gone by then, so it says so from the layout,
// which stays mounted. A success goes away by itself; a failure stays until it is read.
const EVENT = "loadout-verdict-notice";
const SHOW_MS = 4000;

export function announceVerdict(notice: Notice): void {
  window.dispatchEvent(new CustomEvent<Notice>(EVENT, { detail: notice }));
}

export default function VerdictNotice() {
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    const show = (e: Event) => setNotice((e as CustomEvent<Notice>).detail);
    window.addEventListener(EVENT, show);
    return () => window.removeEventListener(EVENT, show);
  }, []);

  useEffect(() => {
    if (!notice?.ok) return;
    const t = setTimeout(() => setNotice(null), SHOW_MS);
    return () => clearTimeout(t);
  }, [notice]);

  if (!notice) return null;
  return (
    <div className="rv-cheer flex flex-wrap items-center gap-3" role={notice.ok ? "status" : "alert"}>
      <span>
        <strong>Ship #{notice.shipId}.</strong> {notice.message}
      </span>
      {!notice.ok && (
        <>
          <Link href={`/review/${notice.shipId}`} prefetch={false} className="hc-link" onClick={() => setNotice(null)}>
            Open the ship
          </Link>
          <Button type="button" variant="ghost" size="sm" onClick={() => setNotice(null)}>
            Dismiss
          </Button>
        </>
      )}
    </div>
  );
}
