export type ScrubOptions = { names?: readonly string[] };
const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PHONE = /(?:\+?\d[\d ().-]{7,}\d)/g;
const SLACK_ID = /<[@#][UBWCG][A-Z0-9]+(?:\|[^>]+)?>|\b[UBWCG][A-Z0-9]{8,}\b/g;

export function scrubPersonalData(text: string, options: ScrubOptions = {}): string {
  const names = [...(options.names ?? [])].filter(Boolean).sort((a, b) => b.length - a.length);
  const withNames = names.reduce((value, name) => value.replace(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "[name]"), text);
  return withNames.replace(EMAIL, "[email]").replace(PHONE, "[phone]").replace(SLACK_ID, "[slack-id]");
}
