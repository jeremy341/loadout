import { runtime } from "../runtime.js";

// Text plumbing shared by retrieval, the cache and the answer pipeline. Kept
// separate from bm25.ts so that module stays pure (no config, no I/O) and unit
// testable offline.

/** Returned by the answer model when the supplied sections do not contain an answer. */
export const NO_ANSWER = "NO_ANSWER";

/** Slack mention / channel / special-token syntax, turned into plain words. */
export function stripSlackSyntax(text: string): string {
  return text
    .replace(/<@[A-Z0-9]+(?:\|[^>]*)?>/gi, " ")
    .replace(/<#[A-Z0-9]+(?:\|[^>]*)?>/gi, " ")
    .replace(/<![^>]*>/gi, " ")
    // Keep the URL, drop the label: <https://x|text> -> https://x
    .replace(/<(https?:\/\/[^|>]+)(?:\|[^>]*)?>/gi, "$1")
    .replace(/:[a-z0-9_+-]+:/gi, " ")
    .replace(/[*_`~>]+/g, " ");
}

/**
 * Cache key normalisation (§5.8): lowercase, Slack syntax out, punctuation out,
 * whitespace collapsed.
 *
 * No stemming and no stopword removal, matching the index itself — the corpus was
 * built without them, so a stemmed query would silently miss indexed terms.
 */
export function normalizeQuestion(text: string): string {
  return stripSlackSyntax(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Absolute URL for an index `documentIds` value, which is always "/docs/…". */
export function absolutize(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  return `${runtime.docs.baseUrl}${url.startsWith("/") ? "" : "/"}${url}`;
}

/** "progress#work" — the short, human-readable label used in a citation. */
export function citeLabel(url: string): string {
  const path = url.replace(/^https?:\/\/[^/]+/i, "");
  const [page, anchor] = path.replace(/^\/docs\/?/, "").split("#");
  const clean = page || "overview";
  return anchor ? `${clean}#${anchor}` : clean;
}

/** Slack mrkdwn link, so the visible text stays short. */
export function slackLink(url: string, label = citeLabel(url)): string {
  return `<${absolutize(url)}|${label}>`;
}

/** Collapse a run of blank lines and trim, for block-kit-safe text. */
export function tidy(text: string): string {
  return text
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Truncate on a word boundary with an ellipsis, never mid-token. */
export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const at = cut.lastIndexOf(" ");
  return `${(at > max * 0.6 ? cut.slice(0, at) : cut).trimEnd()}…`;
}
