import { aiClassify } from "./client.js";
import { MAX_TOKENS } from "./persona.js";
import { resolveUserMentions } from "../memory/users.js";
import { botIdentity } from "../slack/identity.js";
import { BRAND, PROGRAM } from "../config.js";
import { runtime } from "../runtime.js";

// Two-stage web search, plus the chime-in classifier.
//
// Ported from `pixorpheus/src/ai/search.ts` with one substantive change and one
// inversion. The change is the bot's own name in the chime prompt (§1.6). The
// inversion is the important one: for Pixl, the web was a source of live facts.
// For Hannes **the web is never a source for LOADOUT program facts** (§8.1) —
// those come from the docs corpus and nowhere else, because a search result that
// says "LOADOUT launched" would be posted as an answer by a bot people trust.
//
// So this module is gated harder than the original: a message that mentions the
// program at all is routed away from search before the classifier is called, which
// also saves a model round trip on the most common kind of message.

export async function braveSearch(query: string): Promise<string | null> {
  const key = runtime.braveKey;
  if (!key) return null;
  try {
    const res = await fetch(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=5`, {
      headers: { "X-Subscription-Token": key, Accept: "application/json" },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { web?: { results?: { title: string; description: string }[] } };
    return (data.web?.results || [])
      .slice(0, 4)
      .map((r) => `${r.title}: ${r.description}`)
      .join("\n");
  } catch {
    return null;
  }
}

/** Things only the live web can answer: fresh facts, releases, weather, news. */
const WEB_HINTS =
  /\b(news|latest|current(ly)?|today|tonight|yesterday|recent(ly)?|weather|forecast|score|scored|winner|released?|releasing|announce[ds]?|update[ds]?|version|patch|trending|happening|right now|this (week|month|year)|look ?up|google|search (for|up))\b/i;

/** Lookup-shaped questions. Deliberately does not require a "?" — people type
 *  "who is the ceo of hack club" without one all the time. */
const FACTUAL_Q =
  /\b(who (is|are|was|were)|who'?s|when (is|was|did|does|do)|where (is|are|was)|how (much|many|old|tall|far|long)|what('?s| is| are| was| were) the)\b/i;

/** Greetings shaped like questions that never need the web. */
const SMALL_TALK =
  /\b(what'?s|how'?s|how are)\s+(up|good|poppin|goin|going|new|crackin|ya|u|you)\b|\b(wyd|wassup|sup)\b/i;

/**
 * Anything that touches the program belongs to the docs, full stop.
 *
 * This is the gate that keeps a hallucinated or third-party "LOADOUT launches in
 * March" out of a reply. It runs before the classifier so the classifier never
 * gets the chance to ask for it.
 */
const PROGRAM_SCOPED = new RegExp(
  `\\b(${PROGRAM.name.toLowerCase()}|${BRAND.slug.toLowerCase()}|ore|requisition|track xp|hackatime|lapse|era|ship\\w*|builder|rsvp)\\b`,
  "i",
);

export function isProgramScoped(text: string): boolean {
  return PROGRAM_SCOPED.test(text);
}

/**
 * Cheap regex gate in front of the router call. That call is a full model
 * round-trip and in the original it ran on literally every reply, so "yo" paid for
 * an extra LLM call in series before anything was written. Most messages obviously
 * need no search and a regex can tell for free.
 */
export function mightNeedWeb(text: string): boolean {
  const t = text.trim();
  if (t.length < 12) return false;
  if (isProgramScoped(t)) return false;
  if (SMALL_TALK.test(t)) return false;
  if (WEB_HINTS.test(t)) return true;
  return FACTUAL_Q.test(t);
}

export async function extractSearchQuery(messages: string[]): Promise<string | null> {
  if (!runtime.braveKey) return null;
  const combined = messages.join("\n");
  if (!mightNeedWeb(combined)) return null;
  try {
    const res = await aiClassify({
      tier: "utility",
      messages: [
        {
          role: "system",
          content:
            "You are a router, not a chat partner. NEVER answer, greet, or talk to the user. If their message needs up-to-date info from the wider web (current events, news, a third party's public statement, live data, things that change over time), reply with exactly `SEARCH: <query>` where <query> is the ideal web search in English. Otherwise reply with exactly `NONE`. No other output is valid.",
        },
        { role: "user", content: combined },
      ],
      max_tokens: MAX_TOKENS.searchRouter,
    });
    const out = res.data.choices?.[0]?.message?.content?.trim();
    // Require the affirmative marker rather than trusting anything that simply
    // isn't a refusal token. Small models do not reliably follow the "say NONE"
    // half of an instruction like this: asked about "yo whats up" they answer the
    // greeting, and treating that reply as a query fed whole sentences to Brave and
    // pasted the junk results into context as fact. Anything not shaped like
    // SEARCH: is no search.
    const match = out?.match(/^\s*SEARCH\s*:\s*(.+)$/is);
    if (!match) return null;
    const query = match[1].trim().replace(/^["'`]|["'`]$/g, "").split("\n")[0].trim();
    // A real search query is a few keywords. Prose here means the model started
    // chatting again despite the marker.
    if (!query || query.length > 120 || query.split(/\s+/).length > 16) return null;
    if (isProgramScoped(query)) return null;
    return query;
  } catch {
    return null;
  }
}

export type ChimeVerdict = "direct" | "chime" | "skip";

/**
 * Should Hannes respond to this batch of messages at all?
 *
 * Any unrecognised output, and any thrown error, is `"skip"`. The asymmetry is
 * the point: a false skip costs one missed reply, a false chime costs an
 * unrequested bot post in a teenager's conversation.
 */
export async function shouldChimeIn(messages: string[]): Promise<ChimeVerdict> {
  const combined = messages.map(resolveUserMentions).join("\n");
  const botIdHint = botIdentity.userId
    ? `The bot's Slack mention is @${BRAND.slug} (ID <@${botIdentity.userId}>). `
    : "";
  try {
    const res = await aiClassify({
      tier: "utility",
      messages: [
        {
          role: "system",
          content: `${botIdHint}You are deciding whether ${BRAND.name}, the LOADOUT mentor bot, should respond. Reply with exactly one word, nothing else.

DIRECT - someone is clearly talking TO the bot. Signs: mentions "${BRAND.slug}", asks a question in a way that expects the bot to answer, replies directly to something the bot said, or the message is clearly addressed to no one else in the conversation.
CHIME - people are talking among themselves BUT there is a genuinely useful one-line thing only the bot can say (rare, only if it is really there).
SKIP - people chatting between themselves, the bot has no business here.

When in doubt between DIRECT and CHIME, pick DIRECT. When in doubt between CHIME and SKIP, pick SKIP.`,
        },
        { role: "user", content: combined },
      ],
      max_tokens: MAX_TOKENS.chime,
    });
    const word = res.data.choices?.[0]?.message?.content?.trim().toUpperCase().split(/\s/)[0];
    if (word === "DIRECT") return "direct";
    if (word === "CHIME") return "chime";
    return "skip";
  } catch {
    return "skip";
  }
}
