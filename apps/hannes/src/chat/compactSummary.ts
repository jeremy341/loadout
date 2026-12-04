import { sanitizeAIOutput } from "../ai/outputFilter.js";

// The one-line guard that keeps a summarised channel digest from carrying a
// mass-ping token, a spoofed mention or banned language into a public post.
//
// Ported from `pixorpheus/src/chat/compactSummary.ts`, with one deliberate addition: Pixl only ran
// the shared output filter here, which neutralises Slack's `<!…>` syntax but leaves a bare
// `@channel` — and a bare `@channel` pings the workspace. Its test file is
// the reason this exists as its own module: the tests assert on the *source text*
// of `dailyCompact.ts` and `messageHandler.ts` that this function is still called,
// so deleting the call is caught. Keep both halves.

/**
 * `<!channel>` / `@channel` / `@here` / `@everyone`, and any `<@U…>` person token in Slack's own
 * mention syntax. Tested against the *raw* text: after `sanitizeSlackSyntax` runs, the dangerous
 * forms have already been rewritten into harmless ones and would no longer be recognisable.
 */
const BROADCAST_UNSAFE = /<!?(channel|here|everyone)\b|<@[A-Z][A-Z0-9]/i;

export function safeCompactSummary(raw: string | null | undefined): string | null {
  if (!raw) return null;
  // Stricter than the chat path on purpose. `sanitizeAIOutput` already defuses a mass ping by
  // code-spanning it, which is right for a reply to a person who can see the context. A digest is
  // posted to a channel unattended, once a day, and has no reason to quote a ping or to name a
  // participant — a summary containing either has copied chat noise rather than summarised it, and
  // the fail-closed answer is "no digest today", not "a digest that pings the workspace".
  if (BROADCAST_UNSAFE.test(raw)) {
    console.warn("[compact] refused a digest that would ping or single someone out");
    return null;
  }
  return sanitizeAIOutput(raw).trim() || null;
}
