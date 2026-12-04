// In-process counters, reset on restart. Not a metrics system: they exist so
// `/hannes-status` can say something true about the running process, and so a
// reviewer can see which paths actually fire during a test session.
//
// Ported from `pixorpheus/src/stats.ts`. `pixelizations` and `roasts` are gone
// with their features; the docs-side counters replace them.

export const stats = {
  startedAt: Date.now(),
  aiReplies: 0,
  docsAnswers: 0,
  docsCacheHits: 0,
  docsNoAnswer: 0,
  filteredReplies: 0,
  reminders: 0,
  ticketsOpened: 0,
  ticketsClosed: 0,
  shipsSubmitted: 0,
  shipDecisions: 0,
  calculations: 0,
  adviceGiven: 0,
  modelErrors: 0,
  docsRefreshes: 0,
  docsStaleRefreshes: 0,
};

export function bump(key: keyof typeof stats, by = 1): void {
  if (key === "startedAt") return;
  stats[key] += by;
}

export function statsSnapshot(): Record<string, number> {
  const { startedAt, ...rest } = stats;
  return { uptime_s: Math.round((Date.now() - startedAt) / 1000), ...rest };
}
