import { toggleSaveAction } from "@/app/(platform)/dashboard/(shell)/shop/[id]/actions";
import type { FormState } from "@/lib/platform/actions";

// The shared state behind every wishlist button. Each catalog item has one WishlistEntry, so a rail card and a list card for the same
// item never disagree. A card only holds a value from its entry while the person has just acted on it; otherwise it shows the server's.
//
// Removing does not send at once. The item is shown as removed with an Undo for WISHLIST_UNDO_MS; the removal is sent when that time
// ends, or straight away if the last card for the item leaves the page inside the app. Undo keeps it saved and sends nothing. Closing
// or reloading the tab inside the time keeps the item saved, because nothing has been sent.
export const WISHLIST_UNDO_MS = 6000;
export const STATUS_EVENT = "pf-shop-wishlist-status";

export type Local = { saved: boolean; undo: boolean; busy: boolean; error: string | null };
type Intent = "save" | "remove";

const view = (saved: boolean, busy = false, error: string | null = null, undo = false): Local => ({ saved, undo, busy, error });

// The server's value is the truth again once it has changed, and whenever nothing is in flight or waiting to be undone.
const isSettled = (local: Local) => !local.busy && !local.undo;

function say(message: string) {
  window.dispatchEvent(new CustomEvent<string>(STATUS_EVENT, { detail: message }));
}

export class WishlistEntry {
  private local: Local | undefined;
  private readonly subscribers = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private waitingCommit: (() => void) | undefined;
  private mounted = 0;

  constructor(private readonly itemId: string) {}

  // Stable functions, so they can be handed straight to useSyncExternalStore.
  readonly read = (): Local | undefined => this.local;

  readonly subscribe = (notify: () => void) => {
    this.subscribers.add(notify);
    return () => {
      this.subscribers.delete(notify);
    };
  };

  private publish(next: Local | undefined) {
    this.local = next;
    this.subscribers.forEach((notify) => notify());
  }

  settle() {
    if (this.local && isSettled(this.local)) this.publish(undefined);
  }

  // The last card for an item that leaves the page sends any removal still waiting for its undo time.
  track(): () => void {
    this.mounted += 1;
    return () => {
      this.mounted -= 1;
      if (this.mounted <= 0) this.waitingCommit?.();
    };
  }

  private clearRemoval() {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    this.waitingCommit = undefined;
  }

  // Calls the save action. Returns the message to show when it failed, or null when it worked.
  private async send(intent: Intent): Promise<string | null> {
    const body = new FormData();
    body.set("itemId", this.itemId);
    body.set("intent", intent);
    try {
      const result: FormState = await toggleSaveAction({ status: "idle" }, body);
      return result.status === "error" ? result.message : null;
    } catch {
      return intent === "save" ? "Could not save. Try again." : "Could not remove. Try again.";
    }
  }

  // Shows the target value while the request is out, keeps it when the request works, and goes back to the other value when it fails.
  private dispatch(intent: Intent) {
    const target = intent === "save";
    this.publish(view(target, true));
    void this.send(intent).then((error) => {
      if (error) {
        this.publish(view(!target, false, error));
        return;
      }
      this.publish(view(target));
      if (target) say("Saved to your wishlist.");
    });
  }

  save() {
    if (this.local?.busy) return;
    this.dispatch("save");
  }

  // Sends the removal. Runs once per removal: when the undo time ends, or when the last card leaves the page.
  private commitRemoval() {
    this.clearRemoval();
    this.dispatch("remove");
  }

  startRemoval() {
    if (this.local?.busy) return;
    this.clearRemoval();
    this.publish(view(false, false, null, true));
    this.waitingCommit = () => this.commitRemoval();
    this.timer = setTimeout(() => this.commitRemoval(), WISHLIST_UNDO_MS);
    say("Removed from your wishlist. Undo is available for a few seconds.");
  }

  undoRemoval() {
    this.clearRemoval();
    this.publish(view(true));
    say("Kept in your wishlist.");
  }
}

const entries = new Map<string, WishlistEntry>();

export function wishlistEntry(itemId: string): WishlistEntry {
  const known = entries.get(itemId);
  if (known) return known;
  const created = new WishlistEntry(itemId);
  entries.set(itemId, created);
  return created;
}
