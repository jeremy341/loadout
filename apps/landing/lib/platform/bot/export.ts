// The Slack bot's part of a person's data export: whether they let the bot remember facts, the facts it remembers about them (text and
// the two times only), and whether they opted out of style learning. Keyed by Person.slackId. Pure: no database, and every function has
// a bun test (export.test.ts). The reads are in export-data.ts.
//
// API:
//   BOT_EXPORT_MODELS                         the Slack-keyed bot models this export covers (the erasure plan names the same ones)
//   type BotExport                            { memoryConsent, memoryFacts: [{ text, createdAt, updatedAt }], styleOptOut }
//   emptyBotExport() -> BotExport             a person with no Slack id: no consent, no facts, no opt-out
//   botExportView(memory, styleOptedOut) -> BotExport   drops the fact ids and the Slack timestamps, which are internal

export const BOT_EXPORT_MODELS: readonly string[] = Object.freeze(["BotMemoryConsent", "BotMemoryFact", "BotStyleOptOut"]);

export type BotExportFact = { text: string; createdAt: string; updatedAt: string };
export type BotExport = { memoryConsent: boolean; memoryFacts: BotExportFact[]; styleOptOut: boolean };
export type BotMemoryInput = { optedIn: boolean; facts: Array<BotExportFact & { id?: string; sourceTs?: string }> };

export function emptyBotExport(): BotExport {
  return { memoryConsent: false, memoryFacts: [], styleOptOut: false };
}

export function botExportView(memory: BotMemoryInput, styleOptedOut: boolean): BotExport {
  const memoryFacts = memory.facts.map((fact) => ({ text: fact.text, createdAt: fact.createdAt, updatedAt: fact.updatedAt }));
  return { memoryConsent: memory.optedIn, memoryFacts, styleOptOut: styleOptedOut };
}
