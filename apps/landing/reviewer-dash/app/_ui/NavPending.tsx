"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

// The answer to a click on a link while the next page is still being built: a bar under the top bar, and (admin.css) the old page
// dims if the wait is noticeable. Decoration only; the browser and Next still announce the navigation as before.
export default function NavPending() {
  const address = `${usePathname()}?${useSearchParams()}`;
  // The address the click was made from. Pending lasts until the address changes.
  const [from, setFrom] = useState<string | null>(null);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element).closest<HTMLAnchorElement>("a[href]");
      if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      const to = new URL(link.href, location.href);
      if (to.origin !== location.origin || to.pathname.startsWith("/api/")) return;
      if (to.pathname === location.pathname && to.search === location.search) return;
      setFrom(`${location.pathname}${location.search}`);
    };
    const clear = () => setFrom(null);
    // Capture, because Next's links cancel the event to navigate on the client.
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", clear);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", clear);
    };
  }, []);

  useEffect(() => setFrom(null), [address]);

  // A navigation that never lands must not leave the page dimmed.
  useEffect(() => {
    if (!from) return;
    const timer = setTimeout(() => setFrom(null), 10_000);
    return () => clearTimeout(timer);
  }, [from]);

  return from ? <span className="rv-nav-progress" aria-hidden="true" /> : null;
}
