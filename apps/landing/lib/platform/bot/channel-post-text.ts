// Zero-width and control characters, plus the bidi overrides that can make text read in a different order. The zero-width joiner
// (U+200D) stays, because emoji sequences are built with it.
const HIDDEN_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b\u200c\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g;

function clipChars(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length <= max ? text : `${chars.slice(0, max - 1).join("")}…`;
}

export function postSafeText(text: string, max: number): string {
  const flat = text.replace(HIDDEN_CHARS, "").replace(/\s+/g, " ").trim();
  return clipChars(flat.replace(/</g, "‹").replace(/>/g, "›"), max);
}
