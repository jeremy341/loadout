"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ButtonLink } from "@/reviewer-dash/app/_ui/ui";

// The queue the reviewer last looked at (tab, filters, sort, page size), so a ship's "Review queue" link goes back to it.
const KEY = "loadout-review-queue";
const QUEUE_PATH = /^\/review(\/(hardware|spot-check|proposed-bans|reviewed|fraud-reviews))?$/;

export function RememberQueue() {
  const path = usePathname();
  const query = useSearchParams().toString();
  useEffect(() => {
    if (QUEUE_PATH.test(path)) sessionStorage.setItem(KEY, query ? `${path}?${query}` : path);
  }, [path, query]);
  return null;
}

export function QueueBackLink() {
  const [href, setHref] = useState("/review");
  useEffect(() => {
    const saved = sessionStorage.getItem(KEY);
    if (saved && QUEUE_PATH.test(saved.split("?")[0]!)) setHref(saved);
  }, []);
  return (
    <ButtonLink href={href} variant="ghost" size="sm" icon="view-back">
      Review queue
    </ButtonLink>
  );
}
