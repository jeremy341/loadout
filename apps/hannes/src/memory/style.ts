import { db, dbEnabled } from "../db/client.js";
import { aiPost } from "../ai/client.js";
import { MAX_TOKENS } from "../ai/persona.js";

// Voice notes learned from an admin's own messages, injected into every prompt.
//
// Ported from `pixorpheus/src/memory/style.ts`. The sanitiser is the reason this
// file is worth keeping: style notes are **model output derived from chat
// messages that ends up inside every system prompt**, so an unsanitised note is a
// standing prompt-injection channel. `<!channel>`, `<@U…>`, `<https://…|label>`,
// `mailto:`, `slack://` and bare URLs are all removed before storage, and legacy
// rows are cleaned again on load.

export let styleNotes = "";

export async function loadStyleMemory(): Promise<void> {
  if (!dbEnabled()) return;
  try {
    const { data } = await db()
      .from("hannes_style_memory")
      .select("notes")
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle();
    // Rows written before sanitizeStyleNotes existed are cleaned here, not trusted.
    styleNotes = sanitizeStyleNotes(data?.notes || "");
  } catch {
    styleNotes = "";
  }
}

/** Saved style notes never exceed this (the prompt only reads 400 anyway). */
export const STYLE_NOTES_MAX = 1500;

/**
 * Stored as plain prose, always. No Slack control sequence and no URL survives,
 * because these notes are read back into a prompt where a `<@…>` would be a live
 * mention and a `<https://…|text>` would be a live link authored by a model.
 */
export function sanitizeStyleNotes(notes: string): string {
  return notes
    .replace(/<[^>]*>/g, " ")
    .replace(/<|>/g, " ")
    .replace(/\b(?:[a-z][a-z0-9+.-]*:\/\/|mailto:|tel:|slack:|www\.)\S+/gi, " ")
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, STYLE_NOTES_MAX);
}

export async function saveStyleMemory(rawNotes: string): Promise<string> {
  const notes = sanitizeStyleNotes(rawNotes);
  styleNotes = notes;
  if (!notes || !dbEnabled()) return notes;
  try {
    // Single-row table: clear then insert, matching the ported shape. Deleting
    // first means a failed insert cannot leave stale notes looking current.
    await db().from("hannes_style_memory").delete().gte("id", 1);
    await db().from("hannes_style_memory").insert({ id: 1, notes, updated_at: new Date().toISOString() });
  } catch (e) {
    console.error("saveStyleMemory error:", (e as Error).message);
  }
  return notes;
}

export function clearStyleMemory(): Promise<void> {
  styleNotes = "";
  if (!dbEnabled()) return Promise.resolve();
  return db()
    .from("hannes_style_memory")
    .delete()
    .gte("id", 1)
    .then(() => undefined)
    .catch(() => undefined);
}

export function getStyleNotes(): string {
  return styleNotes;
}

/**
 * The prompt asks for concreteness and forbids the categories the identity
 * filter would drop anyway. Note what changed from the ported version: the
 * original analysed "French/English-speaking gen Z users" and aimed to
 * *imitate* them. Hannes's audience is 13–18 and English-only (§4.3), and the
 * goal is to be understood by them, not to pass as one of them.
 */
export async function extractStyle(messages: string[]): Promise<string | null> {
  const combined = messages.join("\n");
  if (combined.trim().length < 40) return null;
  try {
    const res = await aiPost({
      tier: "utility",
      messages: [
        {
          role: "system",
          content:
            "You are analyzing how one person writes in Slack so a mentor bot can match their register. Extract specific speech patterns, vocabulary, abbreviations, punctuation habits, humour type and recurring expressions. Output a concise style guide of 10-15 points, in English, that another model could use to write in the same register. Be specific and concrete, no vague generalities, no praise. Never include anything identifying: no name, age, location, school, gender, sexuality, family, religion, health or contact detail. Do not output URLs, Slack markup or angle-bracket tokens.",
        },
        { role: "user", content: `Analyze these messages and extract the writing style:\n\n${combined}` },
      ],
      max_tokens: MAX_TOKENS.styleExtract,
    });
    return res.data.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    return null;
  }
}
