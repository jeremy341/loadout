import type { WebClient } from "@slack/web-api";
import { db, dbEnabled } from "../db/client.js";
import { aiPost } from "../ai/client.js";
import { MAX_TOKENS } from "../ai/persona.js";
import { BRAND } from "../config.js";
import { botIdentity } from "../slack/identity.js";
import { isIdentityFact, safeFacts } from "./identityFilter.js";

// Per-user memory: harmless preferences only.
//
// Ported from `pixorpheus/src/memory/users.ts` (Hack Club Pixl, MIT) with three
// structural changes rather than a copy:
//
// 1. **Every stored fact carries its author's Slack id as a prefix**
//    (`U0123ABC4: builds keyboards`). The speaker-only invariant is then
//    checkable instead of merely intended: `src/ai/persona.ts` refuses to render
//    a fact whose prefix is not the speaker, so a bug in a caller cannot leak one
//    user's DM-derived memory into a channel reply about someone else.
// 2. **No database is optional.** With `DATABASE_URL` unset the maps below are the
//    whole store and nothing throws (§1.9), so a reviewer can boot the bot against
//    a workspace with no Postgres.
// 3. Table names moved to the `hannes_` namespace (§7.1).

export const userMemory = new Map<string, string[]>();
export const personalityMemory = new Map<string, string[]>();

export function parseFacts(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.filter((f): f is string => typeof f === "string");
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((f: unknown): f is string => typeof f === "string") : [];
    } catch {
      return [];
    }
  }
  return [];
}

/** The stored form: `<slackId>: <fact>`. */
export function factKey(userId: string, fact: string): string {
  return `${userId}: ${fact}`;
}

/** Who a stored fact belongs to, or null when it predates the prefix. */
export function factOwner(fact: string): string | null {
  const m = /^([UW][A-Z0-9]{5,20}): (.*)$/.exec(fact);
  return m ? m[1] : null;
}

export function factBody(fact: string): string {
  const owner = factOwner(fact);
  return owner ? fact.slice(owner.length + 2) : fact;
}

/**
 * The facts about one user that are safe to show or feed to a model, in the
 * prefixed storage form.
 *
 * Every reader goes through this, never `userMemory.get` directly: rows written
 * before the identity filter existed are filtered here too, at read time.
 * Legacy "name is X" facts are dropped by the same call.
 */
export function getSafeFacts(userId: string | null | undefined): string[] {
  if (!userId) return [];
  return safeFacts(parseFacts(userMemory.get(userId))).filter((f) => factOwner(f) === userId);
}

/** Same, for display: the prefix is storage detail, not something to show a user. */
export function getFactsForDisplay(userId: string | null | undefined): string[] {
  return getSafeFacts(userId).map(factBody);
}

/** Same as getSafeFacts, for personality traits. */
export function getSafeTraits(userId: string | null | undefined): string[] {
  if (!userId) return [];
  return safeFacts(parseFacts(personalityMemory.get(userId)));
}

export async function loadMemory(): Promise<void> {
  if (!dbEnabled()) return;
  try {
    const { data } = await db().from("hannes_user_memory").select("slack_user_id, facts");
    for (const row of data || []) userMemory.set(row.slack_user_id, parseFacts(row.facts));
  } catch (e) {
    // Best effort on boot: a memory read that fails must not stop the bot.
    console.warn("[memory] loadMemory failed:", (e as Error).message);
  }
}

export async function loadPersonalityMemory(): Promise<void> {
  if (!dbEnabled()) return;
  try {
    const { data } = await db().from("hannes_user_personality").select("slack_user_id, traits");
    for (const row of data || []) personalityMemory.set(row.slack_user_id, parseFacts(row.traits));
  } catch (e) {
    console.warn("[memory] loadPersonality failed:", (e as Error).message);
  }
}

export async function savePersonality(userId: string, traits: string[]): Promise<void> {
  const clean = safeFacts(traits);
  personalityMemory.set(userId, clean);
  if (!dbEnabled()) return;
  try {
    await db()
      .from("hannes_user_personality")
      .upsert({ slack_user_id: userId, traits: clean, updated_at: new Date().toISOString() }, { onConflict: "slack_user_id" });
  } catch (e) {
    console.error("savePersonality error:", (e as Error).message);
  }
}

export async function saveUserMemory(userId: string, facts: string[]): Promise<void> {
  const clean = safeFacts(facts);
  userMemory.set(userId, clean);
  if (!dbEnabled()) return;
  try {
    await db()
      .from("hannes_user_memory")
      .upsert({ slack_user_id: userId, facts: clean, updated_at: new Date().toISOString() }, { onConflict: "slack_user_id" });
  } catch (e) {
    console.error("saveUserMemory error:", (e as Error).message);
  }
}

export async function forgetUserMemory(userId: string): Promise<void> {
  userMemory.delete(userId);
  personalityMemory.delete(userId);
  displayNames.delete(userId);
  if (!dbEnabled()) return;
  try {
    await db().from("hannes_user_memory").delete().eq("slack_user_id", userId);
    await db().from("hannes_user_personality").delete().eq("slack_user_id", userId);
  } catch (e) {
    console.error("forgetUserMemory error:", (e as Error).message);
  }
}

// Slack display names, cached in memory only. This used to be stored as a
// "name is X" fact and read back from memory, but legacy rows can hold a
// "name is <real name>" fact, and reading it back would surface identity data.
// The name now always comes from the Slack profile, never from stored memory.
const DISPLAY_NAME_TTL_MS = 6 * 3600_000;
const displayNames = new Map<string, { name: string; at: number }>();

export async function ensureUserName(userId: string, client: WebClient): Promise<void> {
  const cached = displayNames.get(userId);
  if (cached && Date.now() - cached.at < DISPLAY_NAME_TTL_MS) return;
  try {
    const info = await client.users.info({ user: userId });
    // Display name only, never real_name: the display name is what the user
    // chose to show the workspace, the real name is identity data.
    const name = (info.user?.profile?.display_name || "").trim();
    if (!name) {
      displayNames.delete(userId);
      return;
    }
    displayNames.set(userId, { name: name.slice(0, 80), at: Date.now() });
  } catch {
    // best-effort
  }
}

export function getDisplayName(userId: string | null | undefined): string | null {
  if (!userId) return null;
  return displayNames.get(userId)?.name ?? null;
}

export function resolveUserMentions(text: string): string {
  return text.replace(/<@([A-Z0-9]+)(?:\|[^>]*)?>/g, (match, uid) => {
    if (uid === botIdentity.userId) return `@${BRAND.slug}`;
    const name = getDisplayName(uid);
    return name ? `@${name}` : match;
  });
}

/**
 * Model meta-chatter that used to land in the fact store ("Nothing worth saving
 * here", "This conversation…"). Seventeen patterns accumulated from real output;
 * dropping them here is cheaper than a re-extraction pass.
 */
export const GARBAGE_PATTERNS = [
  /nothing worth/i,
  /output.*nothing/i,
  /potential consideration/i,
  /is there something/i,
  /could you provide/i,
  /to create a/i,
  /information about/i,
  /multiple messages/i,
  /recurring themes/i,
  /i.d typically need/i,
  /\*\*/,
  /broader context/i,
  /conversation/i,
  /memorable facts/i,
  /this (person|exchange|message)/i,
  /provide more/i,
];

/** One line of model output, cleaned of list markers. */
function cleanLine(line: string): string {
  return line.replace(/^[-•*\d.]+\s*/, "").trim();
}

/** A line worth keeping: real content, not a question, not identity, not chatter. */
function acceptable(fact: string): boolean {
  return (
    fact.length > 3 &&
    fact.length < 80 &&
    !fact.endsWith("?") &&
    !GARBAGE_PATTERNS.some((p) => p.test(fact)) &&
    !isIdentityFact(fact)
  );
}

/**
 * Extract harmless preferences about the author of `messages`.
 *
 * The prompt is a whitelist, not a blacklist: it names what may be captured
 * (interests, opinions, projects) and then still lists every identity category,
 * because "only capture interests" alone has historically not been enough.
 */
export async function extractMemory(userId: string, messages: string[]): Promise<void> {
  const combined = messages.join("\n");
  if (combined.length < 10) return;
  try {
    const res = await aiPost({
      tier: "utility",
      messages: [
        {
          role: "system",
          content: `Extract up to 10 harmless preferences and interests of THE AUTHOR of these messages, things a mentor would remember to be useful next time. Capture ONLY:
- Interests: hobbies, games, music, shows, tech stack, programming languages, favourite things
- Opinions: things they love or hate, strong takes, pet peeves
- Projects: what they are building or have shipped for LOADOUT
NEVER output anything that identifies who they are or where to find them, even if they state it directly: no real name, no age, birthday or grade, no city, country, nationality, timezone or school, no pronouns, gender or sexuality, no family members or relationships, no religion or health, no email, phone, username or social account, no job or employer. If a message only contains that kind of detail, skip it.
RULES:
- Short phrases only, max 10 words each, one per line
- Only things stated BY THE AUTHOR about THEMSELVES, never facts about other people they mention
- If someone says "alex loves keyboards", that is about alex, not the author, SKIP it
- Never state a number of Ore, a level, or an approval: those come from the program, not from memory
- If there is nothing worth saving, output exactly: SKIP
- No bullets, no numbers, no explanations, no meta-commentary, no questions`,
        },
        { role: "user", content: combined },
      ],
      max_tokens: MAX_TOKENS.memoryExtract,
    });
    const raw = res.data.choices?.[0]?.message?.content?.trim();
    if (!raw || raw.toUpperCase() === "SKIP") return;
    const newFacts = raw
      .split("\n")
      .map(cleanLine)
      .filter(acceptable);
    if (!newFacts.length) return;

    // Rewriting the row also purges any legacy identity fact stored before the
    // filter existed, including old "name is X" rows.
    const existing = parseFacts(userMemory.get(userId)).filter((f) => !isIdentityFact(f));
    const deduped = newFacts
      .map((nf) => factKey(userId, nf))
      .filter((nf) => {
        const key = nf.toLowerCase().split(" ").slice(1, 4).join(" ");
        return !existing.some((ef) => ef.toLowerCase().split(" ").slice(1, 4).join(" ") === key);
      });
    if (!deduped.length) return;
    await saveUserMemory(userId, [...existing, ...deduped].slice(-100));
  } catch {
    // Best effort: a failed AI call just means nothing was learned this time.
  }
}

export async function extractPersonality(userId: string, messages: string[]): Promise<void> {
  const combined = messages.join("\n");
  if (combined.length < 20) return;
  try {
    const res = await aiPost({
      tier: "utility",
      messages: [
        {
          role: "system",
          content: `Analyze HOW this person communicates, not what they say. Extract up to 5 stable personality traits. Focus on:
- Communication style (blunt, verbose, terse, enthusiastic…)
- Humour type (dry, deadpan, absurdist…)
- Energy level (high energy, calm, erratic, intense…)
- Recurring behaviours (always uses "…", very short replies, overthinks, hypes people up…)
- How they react (defensive, easygoing, gets excited easily, always sceptical…)
Short phrases only, max 8 words each, one per line. Only note things that feel consistent and distinct. Output nothing if nothing stands out. No bullets, no numbers. Only HOW they talk, never who they are: no name, age, location, school, gender, sexuality, family, religion, health or contact details.`,
        },
        { role: "user", content: combined },
      ],
      max_tokens: MAX_TOKENS.personalityExtract,
    });
    const raw = res.data.choices?.[0]?.message?.content?.trim();
    if (!raw) return;
    const newTraits = raw
      .split("\n")
      .map(cleanLine)
      .filter((t) => t.length > 3 && t.length < 80 && !isIdentityFact(t));
    if (!newTraits.length) return;
    const parsed = safeFacts(parseFacts(personalityMemory.get(userId)));
    const deduped = newTraits.filter((nt) => {
      const key = nt.toLowerCase().split(" ").slice(0, 3).join(" ");
      return !parsed.some((et) => et.toLowerCase().split(" ").slice(0, 3).join(" ") === key);
    });
    if (!deduped.length) return;
    await savePersonality(userId, [...parsed, ...deduped].slice(-30));
  } catch {
    // best-effort
  }
}
