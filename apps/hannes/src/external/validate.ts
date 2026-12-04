// Input validation for the external HTTP API (SPEC §7.3).
//
// Deliberately hand-rolled instead of a schema library: this project has three dependencies and
// the whole surface is four endpoints. What matters is that the checks are explicit and each one
// says *why* the limit exists, so nobody "optimises" it away later.
//
// The rules that are not arbitrary:
//   * Body size is capped before parsing. `express.json` with no limit turns one large POST into
//     one large allocation per request.
//   * A question is capped well below the model's context, because an unbounded string here is an
//     unbounded retrieval-and-generation cost behind it.
//   * `slack_user_id` must look like a Slack id. Not for validation's sake — for the identity
//     guard: the DM relay must never be handed a channel id, a `<!channel>` token, or arbitrary
//     text that then reaches `chat.postMessage`.

export const MAX_QUESTION_CHARS = 500;
export const MAX_BODY_BYTES = 32 * 1024;
export const MAX_REASON_CHARS = 300;

export interface ValidatedAsk {
  question: string;
  fresh: boolean;
}

/** A Slack user id, and nothing else. `U`/`W` prefix, uppercase alphanumerics, 8–11 chars total. */
export function isSlackUserId(raw: unknown): raw is string {
  return typeof raw === "string" && /^[UW][A-Z0-9]{7,10}$/.test(raw);
}

export function isChannelId(raw: unknown): raw is string {
  return typeof raw === "string" && /^C[A-Z0-9]{7,11}$/.test(raw);
}

export function validateAsk(body: unknown): { value: ValidatedAsk } | { error: string } {
  if (!body || typeof body !== "object") return { error: "Expected a JSON object." };
  const q = (body as { question?: unknown }).question;
  if (typeof q !== "string" || !q.trim()) return { error: "`question` is required and must be a non-empty string." };
  if (q.length > MAX_QUESTION_CHARS) return { error: `\`question\` is limited to ${MAX_QUESTION_CHARS} characters; this one is ${q.length}.` };
  // Control characters and Slack markup are stripped rather than rejected: an API caller pasting
  // a question out of Slack should get an answer, not a 400 about `<@U…>`.
  const cleaned = q.replace(/[\r\n\t]+/g, " ").replace(/<@[A-Z0-9|]+>/g, "someone").replace(/<#[A-Z0-9|]+>/g, "a channel").replace(/<[^>]*>/g, "").trim();
  if (cleaned.length < 3) return { error: "That isn't a question I can work with." };
  return { value: { question: cleaned, fresh: Boolean((body as { fresh?: unknown }).fresh) } };
}

export interface ValidatedDm {
  userId: string;
  message: string;
  shipId?: string;
}

export function validateRelayDm(body: unknown): { value: ValidatedDm } | { error: string } {
  if (!body || typeof body !== "object") return { error: "Expected a JSON object." };
  const b = body as { user_id?: unknown; message?: unknown; ship_id?: unknown };
  if (!isSlackUserId(b.user_id)) return { error: "`user_id` must be a Slack user id (U/W followed by 7–10 characters)." };
  if (typeof b.message !== "string" || !b.message.trim()) return { error: "`message` is required." };
  if (b.message.length > MAX_REASON_CHARS) return { error: `\`message\` is limited to ${MAX_REASON_CHARS} characters.` };
  if (/[<@#!]/.test(b.message)) return { error: "`message` may not contain Slack markup or mention tokens — mentions would let this message address a whole channel." };
  const shipId = typeof b.ship_id === "string" ? b.ship_id.trim().toUpperCase() : undefined;
  if (shipId && !/^S-?\d{1,6}$/.test(shipId)) return { error: "`ship_id` must look like S-0007." };
  return { value: { userId: b.user_id, message: b.message.trim(), ...(shipId ? { shipId } : {}) } };
}

/** GitHub only, and only the events we act on. Anything else is acknowledged and ignored. */
export function isSupportedGithubEvent(event: unknown, allowed: readonly string[]): boolean {
  return typeof event === "string" && allowed.includes(event);
}
