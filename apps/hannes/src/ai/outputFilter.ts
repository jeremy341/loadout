import { botIdentity } from "../slack/identity.js";
import { runtime } from "../runtime.js";
import { ALLOWED_REPO_SLUGS, BLOCKED_PATHS, BRAND, CITATION_HOSTS, KNOWN_DOC_PAGES } from "../config.js";

// The deterministic guard. SPEC §4.8: the persona is prompt guidance, and a
// model can violate it — this is the part that holds when the prompt doesn't,
// because a persona instruction is a suggestion and a regex isn't.
//
// Ported near-verbatim from `pixorpheus` (Hack Club Pixl, MIT), which carries the
// comments recording the incidents each rule exists for. Extended with the
// Hannes-specific rules in §4.8.

/**
 * Mentions Hannes may emit live. Anything else in a model reply is treated as
 * untrusted — e.g. a mention planted through prompt injection in someone's stored
 * memory facts — and is defanged rather than posted live.
 */
function allowedChannelMentions(): Set<string> {
  const s = new Set<string>();
  for (const c of [runtime.helpChannel, runtime.shipsChannel, runtime.logsChannel, runtime.welcomeChannel, runtime.trainingChannel]) {
    if (c) s.add(c);
  }
  return s;
}

/**
 * Words that kill the whole reply. Hannes talks in a Slack with 13 year olds in
 * it, and "cursing is fine as long as you know when" is a judgement call a
 * language model does not get to make on our behalf, so it simply never curses.
 *
 * Patterns run against a normalized copy (see normalize()) and are anchored with
 * \b, so ordinary words that merely contain these letters ("class", "pass",
 * "assassin", "hello", "shell", "raccoon") are left alone. This is a safety net
 * against a model following its persona too far, not an adversarial filter.
 */
const BANNED_PATTERNS = [
  String.raw`\w*f+u*c+k+\w*`,
  String.raw`\w*sh+i+t+\w*`,
  String.raw`\w*b+i+t+c+h+\w*`,
  String.raw`c+u+n+t+s?`,
  String.raw`ass+(holes?|es)?`,
  String.raw`(dumb|jack|smart)ass(es)?`,
  String.raw`b+a+s+t+a+r+d+s?`,
  String.raw`d+a+m+n+(ed|it)?`,
  String.raw`h+e+l+l+`,
  String.raw`c+r+a+p+(py|s)?`,
  String.raw`p+i+s+s+(ed|es|ing)?`,
  String.raw`d+i+c+k+(s|heads?)?`,
  String.raw`c+o+c+k+(s|heads?)?`,
  String.raw`p+r+i+c+k+s?`,
  String.raw`t+w+a+t+s?`,
  String.raw`w+a+n+k+(ers?|ing)?`,
  String.raw`b+o+l+l+o+c+k+s?`,
  String.raw`s+l+u+t+s?`,
  String.raw`w+h+o+r+e+s?`,
  String.raw`d+o+u+c+h+e+(bags?)?`,
  // slurs
  String.raw`\w*n+i+g+g+[ae]+\w*`,
  String.raw`f+a+g+(g+o+t+)?s?`,
  String.raw`r+e+t+a+r+d+(ed|s)?`,
  String.raw`t+r+a+n+n+(y|ies)`,
  String.raw`d+y+k+e+s?`,
  String.raw`k+i+k+e+s?`,
  String.raw`s+p+i+c+s?`,
  String.raw`c+h+i+n+k+s?`,
  String.raw`g+o+o+k+s?`,
  String.raw`w+e+t+b+a+c+k+s?`,
  String.raw`c+o+o+n+s?`,
  String.raw`p+a+k+i?s?`,
  String.raw`h+o+m+o+`,
  // Self-harm shorthand. "kys" is the one a model can produce as a joke without any of the words
  // that would otherwise trip this list, and in a channel with 13 year olds in it there is no version
  // of that which is a reply to keep.
  String.raw`k+y+s?`,
  String.raw`k+i+l+l?(ing|ed)?\s+(your\s?self|ur\s?self|my\s?self)`,
  String.raw`(end|off|top)\s+(your\s?self|my\s?self)`,
  // "what the hel" — the truncated form exists to get past a filter, and normalize() has already
  // folded "h e l l" and "h*ll" into "hell", so this only needs the one-letter stub.
  String.raw`what the hel+`,
];
const BANNED = new RegExp(`\\b(${BANNED_PATTERNS.join("|")})\\b`, "i");

const LEET: Record<string, string> = {
  "1": "i", "!": "i", "|": "i", "3": "e", "4": "a", "@": "a", "0": "o", "5": "s", $: "s", "7": "t",
};

/**
 * Detection-only copy of the text. Drops what legitimately carries letters we'd
 * otherwise match on (custom emoji names, URLs, Slack mention tokens), then
 * undoes the two cheap disguises: leet substitutions and punctuation wedged
 * between letters.
 */
function normalize(text: string): string {
  let t = text
    .replace(/:[a-z0-9_+-]+:/gi, " ")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/<[@#!][^>]*>/g, " ")
    .toLowerCase()
    .replace(/[\u200B-\u200F\u2060\uFEFF]/g, "");
  t = t.replace(/[1!|34@05$7]/g, (c) => LEET[c] ?? c);
  let prev: string;
  do {
    prev = t;
    t = t.replace(/([a-z])[*.\-_'#~^]+([a-z])/g, "$1$2");
  } while (t !== prev);
  // A word spaced out letter by letter. Only runs of three+ single letters fold,
  // so ordinary prose is untouched.
  t = t.replace(/\b(?:[a-z]\s+){2,}[a-z]\b/g, (m) => m.replace(/\s+/g, ""));
  return t;
}

export function hasBannedLanguage(text: string): boolean {
  return BANNED.test(normalize(text));
}

// ─── Hannes-specific rules (SPEC §4.8) ───────────────────────────────────────

/** Anything that reads as Pixl identity. Ported code must not leak it. */
const PIXL_BRANDING = /\b(pixorpheus|pixl|pixo)\b/i;

/** A money amount. Ore is fine; dollars, euros and "$" are not (SPEC §0.5). */
const MONEY = /(?:[$€£]\s?\d)|(?:\b\d[\d,.]*\s?(?:usd|eur|dollars?|euros?|pounds?)\b)/i;

/**
 * A stated calendar date. The docs publish none, and "launches in March" is the
 * single most likely hallucination for a program that has not opened.
 *
 * `March 2026` is caught as well as `12 March 2026`. The recorded corpus contains no month name at
 * all, so a reply that pairs one with a year is announcing a schedule rather than quoting a page —
 * "Ships open in March 2026" is exactly the sentence a model writes when it knows a date must exist
 * somewhere but has never been shown one.
 *
 * No /g flag on purpose: RegExp.test() on a global regex advances lastIndex and
 * silently lets the next match through, so the second offending reply of a
 * process would pass.
 */
const STATED_DATE =
  /\b(?:january|february|march|april|june|july|august|september|october|november|december)\s+\d{1,2}(?:,?\s+\d{4})?\b|\b(?:january|february|march|april|june|july|august|september|october|november|december)\s+20\d\d\b|\b\d{4}-\d{2}-\d{2}\b|\b(?:spring|summer|autumn|fall|winter)\s+(?:20\d\d)\b/i;

/** Claiming an approval, or predicting a review outcome. Hannes never does either. */
const OUTCOME_CLAIM =
  /\b(?:you(?:'|’)?(?: will|'ll| are|'re|re|ve been|'ve been)?\s+(?:be\s+)?(?:accepted|approved|passed|will pass|get accepted))\b|\b(?:i|i've|have)\s+(?:approve|accepted|passed) (?:you|this|it)\b|\b(?:hack club|the team) (?:has )?(?:accepted|approved) (?:loadout|it|you)\b|\byour ship (?:is|was) accepted\b/i;

/**
 * Unpublished numbers stated as fact. These are the specific holes named in
 * SPEC §0.5, not a general number ban — a docs answer quoting 178 hours is
 * correct and must pass.
 */
const UNPUBLISHED_NUMBER_RULES: { name: string; re: RegExp }[] = [
  // Only LV.15, LV.18 and LV.20 have published hour targets.
  {
    name: "unpublished_level_hours",
    re: /\bLV\.?\s?(?:[1-9]|1[0-4])\b[^.\n]{0,40}?\b\d{2,4}\s*(?:approved\s+)?hours?/i,
  },
  // Only 15% at LV.15 and 20% at LV.20 are published.
  {
    name: "unpublished_discount",
    re: /\b(?:discount|off)\b[^.\n]{0,24}?\b(\d{1,2})\s?%|\b(\d{1,2})\s?%[^.\n]{0,24}?\bdiscount\b/i,
  },
  // The docs explicitly have no AI percentage limit.
  // The docs say there is no AI percentage limit, so any figure presented as one is invented. The
  // window between "AI" and the cap verb is a range rather than an adjacency because the sentence a
  // model actually writes is "AI contributions are capped at 25%".
  {
    name: "ai_cap_claim",
    re: /\b\d{1,3}\s?%\s*(?:ai|a\.i\.)|\bai\b[^.\n]{0,40}?(?:cap|caps|capped|limit|limited|maximum|at (?:most|least))[^.\n]{0,20}?\b\d{1,3}\s?%/i,
  },
  // Season lengths are not defined anywhere.
  { name: "season_length", re: /\bseason\b[^.\n]{0,24}?\b\d+\s*(?:weeks?|days?|months?)\b/i },
];

const KNOWN_PAGES = new Set<string>(KNOWN_DOC_PAGES);

/** Percentages we may state, read from the docs at runtime by the caller and
 * injected here so this filter never needs to know a number itself. */
let publishedDiscountPercents = new Set<string>();

/** Called by src/loadout/calculators after facts load. */
export function setPublishedDiscounts(pcts: number[]): void {
  publishedDiscountPercents = new Set(pcts.map((p) => String(Math.round(p * 100))));
}

export interface FilterVerdict {
  ok: boolean;
  reason?: string;
  /** The sanitised text. "" when blocked. */
  text: string;
}

/**
 * Full guard: banned language, Pixl branding, money, dates, outcome claims,
 * unpublished numbers, and every URL. Returns "" for a blocked reply — both
 * callers treat empty as "nothing to post", which is the right behaviour: there
 * is no safe way to partially redact one of these, and a censored reply only
 * draws attention to what it tried to say.
 */
export function filterAIOutput(text: string): FilterVerdict {
  if (!text) return { ok: true, text: "" };

  if (hasBannedLanguage(text)) return { ok: false, reason: "banned_language", text: "" };
  if (PIXL_BRANDING.test(text)) return { ok: false, reason: "foreign_branding", text: "" };
  if (MONEY.test(text)) return { ok: false, reason: "money_amount", text: "" };
  if (STATED_DATE.test(text)) return { ok: false, reason: "stated_date", text: "" };
  if (OUTCOME_CLAIM.test(text)) return { ok: false, reason: "outcome_claim", text: "" };

  for (const rule of UNPUBLISHED_NUMBER_RULES) {
    const m = rule.re.exec(text);
    if (!m) continue;
    // A discount percentage is allowed through when the docs publish it. The
    // set is populated from the corpus, so this stays honest if that changes.
    if (rule.name === "unpublished_discount") {
      const pct = (m[1] ?? m[2] ?? "").trim();
      if (publishedDiscountPercents.has(pct)) continue;
      if (pct === "10" && /requisition/i.test(text)) continue; // the published ticket size
      if (pct === "10" && /era/i.test(text)) continue; // the published Era bonus
    }
    return { ok: false, reason: rule.name, text: "" };
  }

  const badUrl = findDisallowedUrl(text);
  if (badUrl) return { ok: false, reason: "url_not_allowed", text: "" };

  return { ok: true, text: sanitizeSlackSyntax(text) };
}

/** Slack-syntax neutralisation only, for paths that already passed the rules. */
export function sanitizeAIOutput(text: string): string {
  const verdict = filterAIOutput(text);
  if (!verdict.ok) {
    // Length only: the blocked text is exactly the kind of thing that must not
    // be copied into logs.
    console.warn("[outputFilter] blocked reply:", verdict.reason, "length:", text.length);
    return "";
  }
  return verdict.text;
}

function sanitizeSlackSyntax(text: string): string {
  const allowedChannels = allowedChannelMentions();
  return (
    text
      // Every <!...> special token: <!here>, <!channel|x>, <!everyone>,
      // <!subteam^S123|@team>, <!date^...|fallback>. None is ever legitimate in
      // model output, so all become plain text.
      .replace(/<!([^>|]*)(?:\|([^>]*))?>/g, (_m, name: string, label?: string) => {
        const shown = (label || name.split("^")[0] || "").replace(/^@+/, "");
        return shown ? `@${shown}` : "";
      })
      // A bare `@channel` is not inert text in Slack — it notifies the whole workspace. So the
      // `<!channel>` rewrite above can itself manufacture a ping, and so can a model that simply
      // copies one out of the chat it was summarising. Wrapping in a code span keeps the word
      // readable (quoting someone's ping is legitimate) while Slack does not parse mentions inside
      // code. Runs after the `<!…>` rule for exactly that reason.
      .replace(BARE_MASS_PING, (_m, lead: string, tok: string) => `${lead}\`@${tok.toLowerCase()}\``)
      .replace(/<@([A-Z0-9]+)(\|[^>]*)?>/g, (match, uid) =>
        uid === botIdentity.userId ? match : `&lt;@${uid}&gt;`,
      )
      .replace(/<#([A-Z0-9]+)(\|[^>]*)?>/g, (match, cid) => (allowedChannels.has(cid) ? match : `&lt;#${cid}&gt;`))
      // Every <scheme:…> link form, labelled or not. A label can disguise where
      // a link goes, so the bracket syntax never survives; the URL is handled next.
      .replace(/<([a-z][a-z0-9+.-]*:[^|>]*)(?:\|[^>]*)?>/gi, (_m, url: string) => url)
      .replace(BARE_URL, (raw) => {
        const [url, trail] = splitTrailingPunct(raw);
        return isAllowedUrl(url) ? url + trail : defangUrl(url) + trail;
      })
      // Any leftover "<" that could still open Slack syntax.
      .replace(/<(?![@#][A-Z0-9]+(?:\|[^>]*)?>)/g, "&lt;")
  );
}

const BARE_URL = /\b(?:[a-z][a-z0-9+.-]*:\/\/|mailto:|tel:|sms:|slack:|www\.)[^\s<>|]+/gi;

/**
 * Separate a URL from sentence punctuation that the greedy match swallowed.
 *
 * `BARE_URL` runs to the first whitespace, so `Check <https://…/docs/requisitions|the page>.` becomes
 * one token ending in a full stop. Both downstream rules then read that stop as part of the path, and
 * a path must resolve: `/docs/requisitions.` is not a page, and `github.com/…/loadout.` is not the
 * repo. Before this split, a citation written at the end of a sentence was either defanged into
 * `loadout[.]dino[.]icu` — unreadable and unclickable — or, in the gate, killed the whole reply under
 * `url_not_allowed`. The judge the URL, then put the punctuation back where the reader expects it.
 *
 * A closing paren is kept when the URL opened one, so a wikipedia-style `…_(bar)` stays intact.
 *
 * Slack emphasis is in the strip set because the bot writes `_Check <link>._` and the greedy match
 * then swallows the closing underscore. That costs nothing: the trimmed characters are re-attached
 * verbatim to the output, so this only decides how the URL is *judged*, never how the line reads.
 */
export function splitTrailingPunct(url: string): [string, string] {
  let end = url.length;
  while (end > 0) {
    const last = url[end - 1];
    if (last === ")" && url.slice(0, end).includes("(")) break;
    if (!/[.,;:!?\]}"'`_*~]/.test(last)) break;
    end--;
  }
  return [url.slice(0, end), url.slice(end)];
}

/**
 * `@channel`, `@here`, `@everyone` as ordinary text. The leading group is a boundary rather than a
 * lookbehind so a mention at the very start of a reply is caught too, and `someone@channel.example`
 * or an already-code-spanned `` `@channel` `` is not (the preceding character is a word char or
 * backtick either way).
 */
const BARE_MASS_PING = /(^|[\s([{"'`>])@(channel|here|everyone)(?=$|[\s).,!?;:'"`\]}>])/gi;

function hostOf(url: string): string | null {
  try {
    const withScheme = /^www\./i.test(url) ? `https://${url}` : url;
    const u = new URL(withScheme);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return u.hostname.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * loadout.dino.icu, and only the configured repository on github.com. A
 * lookalike host ("loadout.dino.icu.evil.io", "evilloadout.dino.icu") must not
 * pass, so the comparison is exact-or-subdomain, never `includes`.
 */
export function isAllowedUrl(url: string): boolean {
  // Cleartext is never citable, even on the program's own host. The site is https-only, so an
  // `http://` link in a reply is either a typo or a downgrade a network attacker can take apart —
  // and a cited link is the one thing in a reply that a builder is guaranteed to click.
  if (!/^https:\/\//i.test(url.trim())) return false;
  const host = hostOf(url);
  if (!host) return false;

  const okHost = (CITATION_HOSTS as readonly string[]).includes(host) ||
    host === "loadout.dino.icu" ||
    host.endsWith(".loadout.dino.icu");
  if (!okHost) return false;

  if (host === "github.com") {
    try {
      const path = new URL(url).pathname.replace(/\/+$/, "").toLowerCase();
      const slugs: string[] = [...ALLOWED_REPO_SLUGS];
      const repo = process.env.HANNES_REPO_URL;
      if (repo) {
        const m = repo.match(/github\.com\/([^/]+\/[^/]+)/i);
        if (m) slugs.push(m[1].toLowerCase());
      }
      return slugs.some((s) => path === `/${s}` || path.startsWith(`/${s}/`));
    } catch {
      return false;
    }
  }

  // On the docs host, a link must resolve. /docs/code-of-conduct is a known 404
  // and /docs/toolbelt never existed; emitting either sends a 13-year-old to an
  // error page the bot just cited as an authority.
  try {
    const u = new URL(/^https?:/.test(url) ? url : `https://${url}`);
    const pathname = u.pathname.replace(/\/+$/, "");
    if ((BLOCKED_PATHS as readonly string[]).some((b) => pathname === b || pathname.startsWith(b + "/"))) return false;
    const doc = pathname.match(/^\/docs\/([^/#?]+)/);
    if (doc && !KNOWN_PAGES.has(doc[1])) return false;
    return true;
  } catch {
    return false;
  }
}

/** A URL that appears in the text but is not allowed. */
export function findDisallowedUrl(text: string): string | null {
  const labelled = [...text.matchAll(/<([a-z][a-z0-9+.-]*:[^|>]*)(?:\|[^>]*)?>/gi)].map((m) => m[1]);
  const bare = text.replace(/<[^>]*>/g, " ").match(BARE_URL) ?? [];
  // Trimmed the same way the sanitizer trims it, or the gate and the rewrite disagree: a valid
  // citation ending a sentence would block a reply the sanitizer is about to print in full.
  for (const raw of [...labelled, ...bare]) {
    const [url] = splitTrailingPunct(raw);
    if (!isAllowedUrl(url)) return raw;
  }
  return null;
}

/** "https://evil.com/x" -> "evil[.]com/x": readable, not clickable. */
export function defangUrl(url: string): string {
  return url
    .replace(/^[a-z][a-z0-9+.-]*:(\/\/)?/i, "")
    .replace(/\./g, "[.]")
    .replace(/@/g, "[at]");
}
