import type { PendingTicketEvent } from "./types.js";

// In-memory help-desk state (SPEC §1.5).
//
// RESTART BEHAVIOUR, stated plainly because it is a real limitation: all four of these
// are lost when the process exits. That is acceptable for the dedupe sets (a restart
// re-opening a duplicate welcome is cosmetic) but not for the title-prompt window, so
// the prompt timestamp is *also* written to `hannes_tickets.title_prompt_ts` and
// `deleteTitlePrompt` falls back to reading it back out of Postgres. A restart therefore
// does not leave an orphaned "set a title" prompt in someone's thread.
//
// The 3-minute title timer is the other restart casualty. If the bot restarts inside
// that window the ticket is created by `createTicket`'s own fallback path on the next
// interaction, and `autoCloseOldTickets` still sees the row, so no ticket is lost — the
// only casualty is the prompt disappearing.

/** msg_ts -> pending title-prompt info, held during the 3-minute window. */
export const pendingTickets = new Map<string, { event: PendingTicketEvent; timer: ReturnType<typeof setTimeout> }>();

/** "Set a title" prompt messages, keyed by ticket msg_ts, deleted on set/skip/resolve. */
export const titlePrompts = new Map<string, { channel: string; ts: string }>();

/** Guards against two concurrent `createTicket` calls for one message. */
export const creatingTickets = new Set<string>();

/** Seen help-channel messages, so a redelivered event cannot create twice. */
export const processedHelpMsgs = new Set<string>();

/** Both dedupe sets expire on the same window; entries are removed, never capped. */
export const DEDUPE_TTL_MS = 10 * 60 * 1000;

export function rememberIn(set: Set<string>, key: string, ttl = DEDUPE_TTL_MS): boolean {
  if (set.has(key)) return false;
  set.add(key);
  const timer = setTimeout(() => set.delete(key), ttl);
  timer.unref?.();
  return true;
}
