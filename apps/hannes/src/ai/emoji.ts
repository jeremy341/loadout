// The "REACT: :emoji:" directive.
//
// Ported in shape from `pixorpheus/src/ai/emoji.ts`, with the entire 53-name
// CUSTOM_EMOJIS list dropped. That list is Pixl's workspace emoji set
// (`pet-gabin`, `orpheus-*`, `alibaba-*`, the pride set, `1984`, `communist`) and
// two things are true about it: it cannot exist in a fresh workspace, and its
// fuzzy fallback was actively dangerous there — the source list omits the two
// emoji the persona demanded (`:yay-pixo:`, `:pixl_pixo_hatching:`), so
// `fixEmojiName` silently rewrote the bot's own signature reactions into whatever
// unrelated name was nearest within edit distance 2.
//
// Hannes therefore uses **built-in Unicode emoji only**, from a list he owns. That
// keeps the Slack app manifest minimal (§2.4, no `emoji:read`/custom-emoji
// dependency) and makes an unknown name a hard miss rather than a fuzzy guess:
// Slack rejects a reaction it does not recognise with `invalid_name`, so a wrong
// guess is a silent API failure, and a nearest-match rewrite turns "I meant
// :pick:" into "I said :sob:".

/** Slack built-in reaction names Hannes may use. All are standard Unicode emoji. */
export const BUILTIN_EMOJIS = [
  "pick",
  "hammer_and_pick",
  "gear",
  "wrench",
  "triangular_ruler",
  "construction",
  "books",
  "memo",
  "bulb",
  "mag",
  "clipboard",
  "white_check_mark",
  "thumbsup",
  "eyes",
  "wave",
  "tada",
  "star",
  "sparkles",
  "pray",
  "muscle",
  "robot_face",
  "hourglass_flowing_sand",
  "stop_sign",
  "warning",
  "see_no_evil",
  "thinking_face",
  "smirk",
  "laughing",
  "sob",
  "tongue",
  "saluting_face",
  "person_bowing",
] as const;

export type BuiltinEmoji = (typeof BUILTIN_EMOJIS)[number];

const CANONICAL = new Map<string, BuiltinEmoji>(BUILTIN_EMOJIS.map((n) => [n, n]));
/** Punctuation-insensitive key, so `hammer-and-pick` finds `hammer_and_pick`. */
const LOOSE = new Map<string, BuiltinEmoji>(BUILTIN_EMOJIS.map((n) => [looseKey(n), n]));

function looseKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function distance(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

/**
 * Resolve anything the model emitted into a real reaction name, or null.
 *
 * The threshold is deliberately tight and asymmetric: a short name tolerates one
 * typo, a long one tolerates two. Above all, an unresolved name returns null
 * instead of the closest match — see the header.
 */
export function fixEmojiName(raw: string): BuiltinEmoji | null {
  const name = raw.replace(/^:|:$/g, "").trim();
  if (!name) return null;
  const exact = CANONICAL.get(name.toLowerCase());
  if (exact) return exact;
  const key = looseKey(name);
  const loose = LOOSE.get(key);
  if (loose) return loose;
  const limit = key.length > 5 ? 2 : 1;
  let best: BuiltinEmoji | null = null;
  let bestD = limit + 1;
  for (const candidate of BUILTIN_EMOJIS) {
    const d = distance(key, looseKey(candidate));
    if (d < bestD) {
      bestD = d;
      best = candidate;
    }
  }
  return bestD <= limit ? best : null;
}

export interface ReactionDirective {
  /** The reply with the REACT line removed. */
  text: string;
  emoji: BuiltinEmoji | null;
}

/**
 * Pull `REACT: :emoji:` out of a reply. Tolerant of the model's formatting drift:
 * missing colons, lowercase `react:`, trailing whitespace, or a reply that is only
 * the directive. Anchored to its own line so ordinary text mentioning "react" is
 * left alone.
 */
export function extractReaction(raw: string): ReactionDirective {
  const match = raw.match(/^[ \t]*react[ \t]*:[ \t]*:?([a-z0-9_+-]+):?[ \t]*$/im);
  if (!match) return { text: raw.trim(), emoji: null };
  const emoji = fixEmojiName(match[1]);
  const text = raw.replace(match[0], "").trim();
  return { text, emoji };
}

/**
 * Normalise any `:name:` the model wrote inline. Unknown names are removed rather
 * than guessed at: an unrecognised custom emoji renders as literal text in the
 * message, which is exactly the kind of thing that makes a reply look broken.
 */
export function normalizeInlineEmoji(text: string): string {
  return text.replace(/:([a-z0-9_+-]+):/gi, (m, name: string) => {
    const fixed = fixEmojiName(name);
    return fixed ? `:${fixed}:` : "";
  });
}
