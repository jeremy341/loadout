"use client";

import { useEffect, useId, useSyncExternalStore, useState } from "react";
import { Button } from "@/components/ui/Button";
import { STAR_PATH_FILLED, STAR_PATH_OUTLINE } from "./SaveButton";
import { STATUS_EVENT, WISHLIST_UNDO_MS, wishlistEntry, type Local, type WishlistEntry } from "./shop-wishlist-state";
import "./shop.css";

// The wishlist control for a shop item: a real button, a star on a card and a star with words on the item page. Its accessible name
// always says what it does and to which item.
// It shows whether ordering is on or off, because a save reserves no stock and locks no price. The shared state, the undo time and the
// save and remove requests live in shop-wishlist-state.ts. Results are spoken by one polite region per page (WishlistStatus). Errors
// are shown under the button with role="alert".
export { WISHLIST_UNDO_MS };

type Mode = "removed" | "saved" | "unsaved";

const WORDS: Record<Mode, string> = { removed: "Undo", saved: "Remove from wishlist", unsaved: "Save to wishlist" };
const NAMES: Record<Mode, (name: string) => string> = {
  removed: (name) => `Undo removing ${name}`,
  saved: (name) => `Remove from wishlist: ${name}`,
  unsaved: (name) => `Save to wishlist: ${name}`,
};
const PRESS: Record<Mode, (entry: WishlistEntry) => void> = {
  removed: (entry) => entry.undoRemoval(),
  saved: (entry) => entry.startRemoval(),
  unsaved: (entry) => entry.save(),
};

// What the button shows: the removal waiting for its undo, else the person's own change, else the server's value.
function modeOf(local: Local | undefined, serverSaved: boolean): Mode {
  if (local?.undo) return "removed";
  return (local ? local.saved : serverSaved) ? "saved" : "unsaved";
}

function useWishlistLocal(entry: WishlistEntry, serverSaved: boolean): Local | undefined {
  const local = useSyncExternalStore(entry.subscribe, entry.read, () => undefined);
  useEffect(() => entry.settle(), [entry, serverSaved]);
  useEffect(() => entry.track(), [entry]);
  return local;
}

// The pixel star. Exported for the Shop page, whose server components cannot read the drawing from a client file.
export function Star({ filled }: Readonly<{ filled: boolean }>) {
  return (
    <svg className="pf-wish-star" viewBox="0 0 12 12" width="12" height="12" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      <path d={filled ? STAR_PATH_FILLED : STAR_PATH_OUTLINE} fill="currentColor" />
    </svg>
  );
}

// `quiet` draws the star alone for the shop cards. While a removal can be undone, the word Undo shows there too.
export function WishlistButton({ itemId, name, saved: serverSaved, className, quiet = false }: Readonly<{ itemId: string; name: string; saved: boolean; className?: string; quiet?: boolean }>) {
  const entry = wishlistEntry(itemId);
  const local = useWishlistLocal(entry, serverSaved);
  const errorId = useId();
  const mode = modeOf(local, serverSaved);
  const busy = local?.busy === true;
  const error = local?.error ?? null;

  return (
    <div className={["pf-wish", className].filter(Boolean).join(" ")} data-state={mode}>
      <div className="pf-wish-row">
        {mode === "removed" ? <span className="pf-wish-note">Removed.</span> : null}
        <Button
          variant={quiet ? "ghost" : "secondary"}
          className={quiet && mode !== "removed" ? "pf-wish-button pf-wish-icon" : "pf-wish-button"}
          aria-label={NAMES[mode](name)}
          aria-disabled={busy || undefined}
          aria-describedby={error ? errorId : undefined}
          onClick={() => {
            if (!busy) PRESS[mode](entry);
          }}
        >
          {quiet && mode === "removed" ? null : <Star filled={mode === "saved"} />}
          {quiet && mode !== "removed" ? null : WORDS[mode]}
        </Button>
      </div>
      {error ? (
        <p id={errorId} className="pf-wish-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

// The page's one polite region for wishlist results. It is not a status role, so the item count stays the page's one status.
export function WishlistStatus() {
  const [message, setMessage] = useState("");
  useEffect(() => {
    const listen = (event: Event) => setMessage((event as CustomEvent<string>).detail);
    window.addEventListener(STATUS_EVENT, listen);
    return () => window.removeEventListener(STATUS_EVENT, listen);
  }, []);
  return (
    <p className="pf-sr" aria-live="polite" aria-atomic="true">
      {message}
    </p>
  );
}
