// Slack text escaping and interpolation for outbound messages.
import type { RawText } from "../text-names";

declare const SAFE: unique symbol;
export type SafeText = string & { readonly [SAFE]: true };

const brand = (text: RawText): SafeText => text as SafeText;

// Zero-width space: keeps "@channel" readable but stops it being a broadcast word.
const ZWSP = "\u200b";
// Control characters except newline and tab, plus the bidi overrides that can make text read in a different order.
const HIDDEN_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g;
const BROADCAST_WORD = /@(channel|here|everyone)\b/gi;
// "name.tld", with or without a path: "bit.ly/x", "evil.com", "https://evil.com". The last label is letters only,
// so versions and decimals such as "1.2" or "3.5" are left alone.
const BARE_DOMAIN = /\b((?:[a-z0-9][a-z0-9-]*\.)+)([a-z]{2,})\b/gi;

// Escapes the three characters Slack treats as markup and breaks broadcast words. Returns a plain string.
export function neutralise(text: RawText): RawText {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(BROADCAST_WORD, `@${ZWSP}$1`);
}

// Developer-authored copy that may hold angle brackets, for example a usage line "/loadout-ship <text>".
export function escapeText(text: RawText): SafeText {
  return brand(neutralise(text));
}

// "evil.com/x" becomes "evil[.]com/x", so Slack does not turn it into a link.
export function defangDomains(text: RawText): RawText {
  return text.replace(BARE_DOMAIN, (_all, labels: RawText, tld: RawText) => `${labels.replace(/\./g, "[.]")}${tld}`);
}

export type UserTextOptions = {
  // Cut to this many characters before escaping, so an entity is never cut in half.
  max?: number;
  // Collapse line breaks and runs of spaces, for labels that sit inside one line.
  oneLine?: boolean;
  // Defang bare domains, for text the bot posts in a public place.
  defangDomains?: boolean;
};

function truncate(text: RawText, max: number | undefined): RawText {
  if (max === undefined || text.length <= max) return text;
  const cut = text.slice(0, max);
  // Do not leave half of a surrogate pair at the end.
  return /[\ud800-\udbff]$/.test(cut) ? cut.slice(0, -1) : cut;
}

// Text typed by a person (or taken from the site or a model). Clean, shorten, optionally flatten and defang, then escape.
export function userText(text: RawText, options: UserTextOptions = {}): SafeText {
  let out = text.replace(HIDDEN_CHARS, "");
  if (options.oneLine) out = out.replace(/\s+/g, " ").trim();
  out = truncate(out, options.max);
  if (options.defangDomains) out = defangDomains(out);
  return brand(neutralise(out));
}

export type Interpolation = SafeText | number;

// mrkdwn`<@${mention(id)}> shipped ${userText(title)}`: the literal parts are the author's own markup and are kept;
// every value must already be SafeText (or a number). A plain string value does not compile; escape it first.
export function mrkdwn(strings: TemplateStringsArray, ...values: readonly Interpolation[]): SafeText {
  let out = strings[0] ?? "";
  values.forEach((value, i) => {
    out += String(value) + (strings[i + 1] ?? "");
  });
  return brand(out);
}

// Joins parts with a separator the author wrote. Empty parts are skipped, so an optional piece leaves no gap.
export function joinSafe(parts: readonly SafeText[], separator: RawText = "\n"): SafeText {
  return brand(parts.filter((p) => p !== "").join(separator));
}
