"use client";

import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { DOCS_ORIGIN_KEY, docsOriginFor, isDocsPath, type DocsOrigin } from "@/lib/platform/docs-layout";

function readOrigin(): DocsOrigin | null {
  try {
    const value = window.sessionStorage.getItem(DOCS_ORIGIN_KEY);
    return value === "home" || value === "projects" ? value : null;
  } catch {
    return null;
  }
}

const CHANGED = "loadout-docs-origin-changed";
function remember(origin: DocsOrigin) {
  window.sessionStorage.setItem(DOCS_ORIGIN_KEY, origin);
  window.dispatchEvent(new Event(CHANGED));
}

// Remembers, for this tab, whether the reader last came from the homepage or from the dashboard. It sits in the root layout so it
// sees client-side navigation too. A page outside the docs that names no origin leaves the last answer alone.
export function DocsOriginTracker() {
  const pathname = usePathname() ?? "";
  useEffect(() => {
    try {
      if (isDocsPath(pathname)) {
        // Opened straight on a docs page (a bookmark, a shared link): the referrer is the only hint there is.
        if (readOrigin() === null && document.referrer) {
          const from = new URL(document.referrer);
          const origin = from.origin === window.location.origin ? docsOriginFor(from.pathname) : null;
          if (origin) remember(origin);
        }
        return;
      }
      const origin = docsOriginFor(pathname);
      if (origin) remember(origin);
    } catch {
      // Storage can be switched off; the docs then use their default way back.
    }
  }, [pathname]);
  return null;
}

function subscribe(notify: () => void) {
  window.addEventListener(CHANGED, notify);
  return () => window.removeEventListener(CHANGED, notify);
}

// The reader's origin. The server cannot see it, so the first render uses the default way back and the real answer follows.
export function useDocsOrigin(): DocsOrigin | null {
  return useSyncExternalStore(subscribe, readOrigin, () => null);
}
