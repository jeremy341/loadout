// A typed trigger is matched as a whole word. In review channels only a Slack mention counts.
const NOT_WORD = "[^\\p{L}\\p{N}_]";

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// True when the text mentions the bot by its Slack id. A typed name does not count.
export function isMentioned(text: string, botUserId: string): boolean {
  return Boolean(botUserId) && text.includes(`<@${botUserId}>`);
}

export function isAddressed(text: string, triggerWords: readonly string[], botUserId: string): boolean {
  if (isMentioned(text, botUserId)) return true;
  for (const word of triggerWords) {
    const w = word.trim();
    if (!w) continue;
    const re = new RegExp(`(^|${NOT_WORD})${escapeRegex(w)}($|${NOT_WORD})`, "iu");
    if (re.test(text)) return true;
  }
  return false;
}
