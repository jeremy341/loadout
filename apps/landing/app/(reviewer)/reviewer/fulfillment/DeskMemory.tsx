"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

// The order list as last looked at (search, filters, sort, page), so an order's way back goes to it.
const KEY = "loadout-desk-list";

export function RememberDesk() {
  const path = usePathname();
  const query = useSearchParams().toString();
  useEffect(() => {
    if (path === "/fulfillment") sessionStorage.setItem(KEY, query ? `${path}?${query}` : path);
  }, [path, query]);
  return null;
}

export function DeskBackLink() {
  const [href, setHref] = useState("/fulfillment");
  useEffect(() => {
    const saved = sessionStorage.getItem(KEY);
    if (saved?.startsWith("/fulfillment?")) setHref(saved);
  }, []);
  return (
    <Link href={href} className="hc-link fd-back">
      ← All orders
    </Link>
  );
}
