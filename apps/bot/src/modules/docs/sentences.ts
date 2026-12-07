export const FALLBACK_MAX_CHARS = 600;

export function sentencesOf(text: string): string[] {
  return text.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+(?=[A-Z0-9"“(\[*])/).filter(Boolean);
}

// Whole sentences only. If even the first sentence is longer than the limit, cut at a word boundary and mark the cut.
export function cutAtSentence(text: string, max = FALLBACK_MAX_CHARS): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const sentences = sentencesOf(clean);
  let out = "";
  for (const sentence of sentences) {
    const next = out ? `${out} ${sentence}` : sentence;
    if (next.length > max) break;
    out = next;
  }
  return out || cutAtWord(clean, max);
}

function cutAtWord(text: string, max: number): string {
  const head = text.slice(0, max);
  const space = head.lastIndexOf(" ");
  return `${(space > 0 ? head.slice(0, space) : head).replace(/[,;:\s]+$/, "")}…`;
}
