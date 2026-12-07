// Code host notices: the rules behind app/api/code-host. Pure: no database, no clock; every function has a bun test (code-host.test.ts).
//
// The host is GitHub's scheme: header x-hub-signature-256 = "sha256=" + hex HMAC-SHA256 of the raw body (no timestamp in GitHub's
// scheme, so the replay window is the delivery id, which the outbox dedupes on). Events: "ping" (answered), "push" to main and
// "pull_request" merged into main. Bot accounts are ignored.
//
// API:
//   CODE_HOST_SIGNATURE_HEADER, CODE_HOST_EVENT_HEADER, CODE_HOST_DELIVERY_HEADER      header names (lower case)
//   CODE_HOST_MAX_BODY_BYTES = 512 KB                                                   read before any parse
//   codeHostSettings(env?) -> { secret, channelId } | null     null unless LOADOUT_CODE_HOST_NOTICES is exactly "on", the secret is at
//                                                       least 16 characters and the channel id is a channel's Slack id
//   verifyCodeHostSignature({ secret, signature, body }) -> boolean   constant time, over the raw bytes
//   deliveryIdOf(raw) -> string | null                  8 to 80 letters, digits or dashes
//   codeHostDecision(event, payload) -> { kind: "ping" | "ignored" | "invalid" } | { kind: "notice"; text }
import { mergePost, pushPost, type PushCommit } from "../bot/channel-posts";

export {
  CODE_HOST_DELIVERY_HEADER, CODE_HOST_EVENT_HEADER, CODE_HOST_MAX_BODY_BYTES,
  CODE_HOST_SIGNATURE_HEADER, codeHostSettings, deliveryIdOf, verifyCodeHostSignature,
} from "./code-host-auth";

const FULL_SHA = /^[0-9a-f]{7,40}$/;
const MAIN = "refs/heads/main";

type Rec = Record<string, unknown>;
export type CodeHostDecision = { kind: "ping" } | { kind: "ignored" } | { kind: "invalid" } | { kind: "notice"; text: string };

const isRecord = (value: unknown): value is Rec => typeof value === "object" && value !== null && !Array.isArray(value);
const isSafeInteger = (value: unknown): value is number => Number.isSafeInteger(value);

function textField(record: Rec, key: "message" | "title"): string {
  return typeof record[key] === "string" ? record[key] : "";
}

// Bot accounts are ignored: GitHub marks them by type, and their logins end in "[bot]".
function isBot(account: unknown): boolean {
  if (!isRecord(account)) return false;
  return account.type === "Bot" || hasBotLogin(account);
}

function hasBotLogin(account: Rec): boolean {
  return typeof account.login === "string" && account.login.endsWith("[bot]");
}

function shortSha(commit: Rec): string {
  return typeof commit.id === "string" && FULL_SHA.test(commit.id) ? commit.id.slice(0, 7) : "";
}

function commitOf(raw: Rec): PushCommit {
  const sha = shortSha(raw);
  const message = textField(raw, "message");
  return { sha, subject: message.split("\n")[0] ?? "" };
}

function pushDecision(payload: Rec): CodeHostDecision {
  if (payload.ref !== MAIN || payload.deleted === true) return { kind: "ignored" };
  const commits = Array.isArray(payload.commits) ? payload.commits.filter(isRecord).map(commitOf) : [];
  if (commits.length === 0) return { kind: "ignored" };
  const size = payload.size;
  const total = isSafeInteger(size) ? Math.max(size, commits.length) : commits.length;
  return { kind: "notice", text: pushPost(total, commits) };
}

function mergeNotice(pr: Rec): CodeHostDecision {
  const base = isRecord(pr.base) ? pr.base : {};
  const number = pr.number;
  if (base.ref !== "main" || !isSafeInteger(number)) return { kind: "ignored" };
  const author = pullRequestAuthor(pr);
  const title = textField(pr, "title");
  return { kind: "notice", text: mergePost(number, title, author) };
}

function pullRequestAuthor(pr: Rec): string {
  return isRecord(pr.user) && typeof pr.user.login === "string" ? pr.user.login : "unknown";
}

// A pull request counts only when it was merged (not just closed) into main, and not by a bot.
function mergeDecision(payload: Rec): CodeHostDecision {
  const pr = isRecord(payload.pull_request) ? payload.pull_request : null;
  if (payload.action !== "closed" || pr === null) return { kind: "ignored" };
  if (pr.merged !== true || isBot(pr.user)) return { kind: "ignored" };
  return mergeNotice(pr);
}

// The event decides what the payload means. A payload that is not an object is invalid whatever the event.
export function codeHostDecision(event: string | null, payload: unknown): CodeHostDecision {
  if (event === "ping") return { kind: "ping" };
  if (!isRecord(payload)) return { kind: "invalid" };
  if (isBot(payload.sender)) return { kind: "ignored" };
  if (event === "push") return pushDecision(payload);
  if (event === "pull_request") return mergeDecision(payload);
  return { kind: "ignored" };
}
