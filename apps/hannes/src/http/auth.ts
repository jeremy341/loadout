import { createHmac, timingSafeEqual } from "node:crypto";
import { runtime } from "../runtime.js";

// Request authentication for the in-cluster HTTP surface (SPEC §7.3).
//
// Hannes runs with no public hostname: Slack is Socket Mode (outbound only) and this Express
// instance is reached from inside the cluster. That does not make the endpoints free to trust —
// anything that can route to the port can call them — so both guard rules hold:
//
//   * **Unconfigured means unavailable, never open.** If the key or the signing secret is not set,
//     the endpoint returns 503 and does the work not at all. The dangerous failure mode for an
//     optional integration is a default that accepts every request, and a missing secret is
//     exactly that unless the route refuses first.
//   * **Comparisons are constant-time.** An API key and a webhook signature are both secrets an
//     attacker can probe repeatedly; `===` leaks a prefix through timing.
//
// The HMAC path is computed over the raw body, not a re-stringified object. JSON that went through
// `JSON.stringify` after parsing does not match what GitHub signed (key order and whitespace are
// preserved by GitHub, not by us), so the route must capture the bytes — see `rawBodyMiddleware`.

/** Length-checked, constant-time string compare. Never shorter than the secret's own length. */
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a ?? "", "utf8");
  const bb = Buffer.from(b ?? "", "utf8");
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

/** `Authorization: Bearer <HANNES_API_KEY>` or `x-hannes-key`. Either is accepted; both are compared the same way. */
export function checkApiKey(req: { headers: Record<string, unknown> }): { ok: boolean; reason?: "unconfigured" | "unauthorized" } {
  if (!runtime.apiKey) return { ok: false, reason: "unconfigured" };
  const header = req.headers.authorization ?? req.headers["x-hannes-key"] ?? "";
  const raw = Array.isArray(header) ? String(header[0] ?? "") : String(header ?? "");
  const given = raw.startsWith("Bearer ") ? raw.slice(7).trim() : raw.trim();
  if (!given) return { ok: false, reason: "unauthorized" };
  return safeEqual(given, runtime.apiKey) ? { ok: true } : { ok: false, reason: "unauthorized" };
}

/**
 * Verify a GitHub `X-Hub-Signature-256` over the raw body.
 *
 * Returns `unconfigured` when no secret is set, `bad_format` when the header is missing or not
 * the `sha256=` form GitHub sends, and `mismatch` when the bytes do not match. The distinction is
 * logged, never returned to the caller: an attacker probing the endpoint learns nothing from it,
 * and the operator running without a secret gets a clear line in their own log.
 */
export function verifyGithubSignature(rawBody: Buffer, signatureHeader: string | undefined): { ok: boolean; reason?: "unconfigured" | "bad_format" | "mismatch" } {
  const secret = runtime.githubWebhookSecret;
  if (!secret) return { ok: false, reason: "unconfigured" };
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) return { ok: false, reason: "bad_format" };
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const given = signatureHeader.slice(7);
  if (given.length !== expected.length) return { ok: false, reason: "mismatch" };
  return safeEqual(given, expected) ? { ok: true } : { ok: false, reason: "mismatch" };
}

/**
 * Express needs the raw request bytes for the HMAC, and `express.json()` consumes the stream.
 * This keeps a copy on the request for the webhook route only, and leaves everything else alone.
 */
export function captureRawBody(req: { body?: unknown } & Record<string, unknown>, _res: unknown, next: () => void): void {
  const chunks: Buffer[] = [];
  const stream = req as unknown as { on?: (e: string, cb: (c: Buffer) => void) => void };
  if (typeof stream.on !== "function") return next();
  stream.on("data", (c: Buffer) => chunks.push(c));
  stream.on("end", () => {
    (req as Record<string, unknown>)[RAW_BODY] = Buffer.concat(chunks);
    next();
  });
}

export const RAW_BODY = "__hannesRawBody";

export function rawBody(req: unknown): Buffer {
  const held = (req as Record<string, unknown> | undefined)?.[RAW_BODY];
  if (Buffer.isBuffer(held)) return held;
  // Fall back to the parsed body rather than treating it as an empty signature: the route then
  // reports a mismatch instead of accepting a request that skipped the parser.
  const body = (req as { body?: unknown } | undefined)?.body;
  return Buffer.from(typeof body === "string" ? body : JSON.stringify(body ?? ""), "utf8");
}
