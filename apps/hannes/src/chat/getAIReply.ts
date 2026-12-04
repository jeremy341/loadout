import type { WebClient } from "@slack/web-api";
import { streamedAICall, AIError, aiEnabled, NO_CREDITS, RATE_LIMITED } from "../ai/client.js";
import { MAX_TOKENS, buildChatMessages, detectPromptLeak } from "../ai/persona.js";
import { extractReaction } from "../ai/emoji.js";
import { extractSearchQuery, braveSearch } from "../ai/search.js";
import { rateLimitMessage, take } from "../ai/rateLimit.js";
import { getSafeFacts, getSafeTraits } from "../memory/users.js";
import { getStyleNotes } from "../memory/style.js";
import { programFacts } from "../memory/program.js";
import { escapeMrkdwn } from "../slack/escape.js";
import { BRAND } from "../config.js";
import { bump } from "../stats.js";
import type { AIReplyResult, AIMessage } from "../ai/types.js";

// The conversation entry point.
//
// **This file does not exist in the Pixl snapshot.** SPEC §1.6 records that
// `getAIReply` has zero call sites outside `src/ai/` and that the whole
// orchestration layer — in-thread chat, the chime-in decision, thread seeding,
// the help-channel docs hook — is design work rather than a port. What follows is
// that reconstruction, built on the ported pieces and holding their invariants:
//
// • Persona assembly comes from `src/ai/persona.ts`, so the cached system prefix
//   stays byte-identical and untrusted text stays inside a labelled user turn.
// • Corpus text never enters here. Docs answering is `src/docs/answer.ts` and its
//   own model call (§5.6). An ordinary chat message must not pay the docs tokens.
// • Every reply passes `sanitizeAIOutput`, twice: inside `streamedAICall` on each
//   live preview, and again on the final text.
// • A detected prompt leak discards the message rather than editing it.

export interface ReplyOptions {
  client: WebClient;
  channel: string;
  threadTs?: string;
  userId: string | null;
  /** The batched messages, already resolved to readable names. */
  messages: string[];
  /** Seeded thread (or DM) history, oldest first. */
  history?: AIMessage[];
  isDM?: boolean;
  /** Addressed directly (mention, DM, or reply to Hannes). */
  isMention?: boolean;
  /** One line telling the model why it is replying, e.g. "you were mentioned". */
  chimeLine?: string;
  threadLine?: string;
  /** Post the "…" placeholder now so the reply feels instant. */
  placeholder?: Promise<string | undefined>;
}

/**
 * Trusted orientation for this turn: where in a thread we are, whether the bot was
 * spoken to, and the current time. Deterministic text, so it lives in the trusted
 * block rather than the untrusted one.
 */
function situationLine(o: ReplyOptions): string {
  const bits = [
    o.isDM ? "This is a direct message: only the two of you can see it." : "This is a public channel.",
    o.isMention ? "You were addressed directly." : "You are choosing whether to join a conversation between other people.",
    `Today is ${new Date().toISOString().slice(0, 10)}, and nothing here is a date you may state as a LOADOUT milestone.`,
  ];
  return o.threadLine ? `${o.threadLine}\n${bits.join(" ")}` : bits.join(" ");
}

async function webContext(messages: string[]): Promise<string[]> {
  const query = await extractSearchQuery(messages);
  if (!query) return [];
  const results = await braveSearch(query);
  return results ? [results] : [];
}

export async function getAIReply(o: ReplyOptions): Promise<AIReplyResult & { silent: boolean }> {
  const userText = o.messages.map(escapeMrkdwnSafe).join("\n").trim();
  if (!userText) return { text: null, emoji: null, silent: true };

  // The docs-answer path shares this limiter (§1.6: Pixl's FAQ hook fired an
  // unthrottled model call).
  const verdict = take(o.userId, "chat");
  if (!verdict.allowed) {
    // Silence is the default for a chime; someone who addressed the bot directly
    // gets told, once, in Hannes's voice rather than Pixl's.
    if (o.isMention) return { text: rateLimitMessage(verdict), emoji: null, silent: false };
    return { text: null, emoji: null, silent: true };
  }

  if (!aiEnabled()) return { text: null, emoji: null, silent: true };

  const facts = o.userId ? getSafeFacts(o.userId).map((text) => ({ text })) : [];
  const traits = o.userId ? getSafeTraits(o.userId) : [];
  const style = getStyleNotes();
  const searchResults = await webContext(o.messages);

  const messages: (AIMessage | ReturnType<typeof buildChatMessages>[number])[] = buildChatMessages({
    userText,
    context: {
      threadLine: situationLine(o),
      chimeLine: o.chimeLine,
      // Program facts are admin-authored and advisory, and they never override
      // the docs; the persona says so, and so does the label here.
      mathContext: programFacts().length ? `Admin notes (advisory, the docs win): ${programFacts().join(" | ")}` : undefined,
    },
    untrusted: {
      facts,
      traits,
      styleNotes: style ? [style] : [],
      searchResults,
    },
    speakerId: o.userId,
  });

  const history = o.history ?? [];
  const body = {
    tier: "chat" as const,
    // Insert the seeded conversation between the system prompt and this turn,
    // keeping the cached prefix intact because the system message is untouched.
    messages: [messages[0], ...history, ...messages.slice(1)],
    max_tokens: MAX_TOKENS.chat,
    temperature: 0.9,
  };

  let handle: Awaited<ReturnType<typeof streamedAICall>>;
  try {
    handle = await streamedAICall(
      o.client,
      { channel: o.channel, thread_ts: o.threadTs, mrkdwn: true },
      body,
      { placeholder: o.placeholder },
    );
  } catch (e) {
    const code = e instanceof AIError ? e.code : RATE_LIMITED;
    bump("modelErrors");
    if (code === NO_CREDITS && o.isMention) {
      return { text: `The model behind ${BRAND.name} is out of credits, so I can't answer right now.`, emoji: null, silent: false };
    }
    // RATE_LIMITED / transient: stay silent rather than posting noise.
    return { text: null, emoji: null, silent: true };
  }

  const raw = handle.rawContent;
  if (!raw.trim()) {
    await handle.discard();
    return { text: null, emoji: null, silent: true };
  }

  // A reply that leaks or restates the prompt is deleted, not edited: an edited
  // message keeps a visible history of the leak.
  if (detectPromptLeak(raw)) {
    bump("filteredReplies");
    await handle.discard();
    return { text: null, emoji: null, silent: true };
  }

  // `SKIP` is the persona's "say nothing" protocol for a chime-in.
  if (/^skip\b/i.test(raw.trim()) && !o.isMention) {
    await handle.discard();
    return { text: null, emoji: null, silent: true };
  }

  const { text, emoji } = extractReaction(raw);
  // finalize() sanitises again and, on an empty result, deletes the placeholder —
  // so a banned-language reply never appears at all.
  await handle.finalize(text);
  if (!text) return { text: null, emoji: null, silent: true };

  if (emoji) {
    // A reaction is a bonus; failing one must not fail the reply.
    void o.client.reactions.add({ channel: o.channel, timestamp: o.threadTs ?? "", name: emoji }).catch(() => {});
  }

  bump("aiReplies");
  return { text, emoji, silent: false };
}

function escapeMrkdwnSafe(text: string): string {
  // Slack already delivers mrkdwn, so only stray angle brackets from the raw
  // event payload need neutralising; full escaping would mangle real formatting.
  return text.replace(/<(?![@#/!a-z][^>]*>)/g, "&lt;");
}
