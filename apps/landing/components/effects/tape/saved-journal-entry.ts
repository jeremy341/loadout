// The journal writer and the project timeline share this handoff during client navigation. A marker that nothing picks up within the
// window is dropped, so a tape cannot play on a plain visit later in the same session.
const MARKER_TTL_MS = 10_000;
let pending: { entryId: string; at: number } | undefined;

export function queueSavedJournalEntry(entryId: string | undefined, now: number = Date.now()): void {
  pending = entryId ? { entryId, at: now } : undefined;
}

export function takeSavedJournalEntry(entryId: string | undefined, now: number = Date.now()): boolean {
  if (!entryId || !pending || pending.entryId !== entryId) return false;
  const fresh = now - pending.at <= MARKER_TTL_MS;
  pending = undefined;
  return fresh;
}
