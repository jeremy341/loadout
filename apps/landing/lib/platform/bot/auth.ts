// Auth, body checks and JSON helpers for the Slack bot's internal routes (app/api/internal/bot). Only the `slack-bot` service
// key may call them (lib/platform/service-keys.ts). The checks are pure and tested in auth.test.ts. The database modules load
// lazily, so the tests never reach Prisma.
//
// API:
//   BOT_SERVICE, BOT_ROUTE_LIMIT (300 a minute per route), MAX_BODY_CHARS (16000)
//   type Check<T> = { ok: true; value: T } | { ok: false; message: string }
//   isSlackId(raw), checkSlackId(raw, field), checkSlackTs(raw, field), checkRouteId(raw, field), checkCode(raw, field)
//   checkText(raw, field, max, required)       trimmed; counts characters, not bytes
//   checkOptionalText(raw, field, max)         undefined leaves a field alone; null or blank clears it
//   checkOptionalSlackId(raw, field)           undefined leaves a field alone; null clears it
//   checkEnum(raw, field, values), checkBool(raw, field)
//   optionalWith(raw, check)                   undefined stays undefined, otherwise the check runs
//   nullableWith(raw, check)                   undefined or null becomes null, otherwise the check runs
//   checkFields(body, allowed)                 a plain object with no unknown keys
//   checkPersonSlackId(raw, field), checkChannelSlackId(raw, field)   U or W for a person, C or G for a channel
//   checkQueryKeys(url, allowed)               a query string with no unknown parameter
//   queryText(url, name, max, required?)       one query parameter, trimmed
//   readJson(request, optional?)               at most MAX_BODY_CHARS characters; invalid JSON is refused
//   readTextBody(request, spec)                readJson, checkFields, then the required text field, in that order
//   botJson(id, body, status?), botError(id, status, code, message?), botInvalid(id, message)
//   requireBot(request, deps?)                 401/403 JSON, or null when the caller may continue
//   botGuard(request, route, deps?)            requireBot, then the per-route minute limit (429)
import { clientIp } from "../client-ip";
import { readCappedBody } from "../media-limits";
import { requestId } from "../request-id";
import { requireServiceKey, type EnvSource, type ServiceKeyAudit } from "../service-keys";

export const BOT_SERVICE = "slack-bot" as const;
export const BOT_ROUTE_LIMIT = 300;
export const BOT_ADDRESS_LIMIT = 1200;
export const MAX_BODY_CHARS = 16_000;
const MINUTE_MS = 60_000;

export type Check<T> = { ok: true; value: T } | { ok: false; message: string };
export type BotAuthDeps = { env?: EnvSource; audit?: ServiceKeyAudit };

const SLACK_ID = /^[CGUBW][A-Z0-9]{8,20}$/;
const PERSON_ID = /^[UW][A-Z0-9]{8,20}$/;
const CHANNEL_ID = /^[CG][A-Z0-9]{8,20}$/;
const SLACK_TS = /^\d{10}\.\d{6}$/;
const ROUTE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const CODE = /^[a-z][a-z0-9_]{0,39}$/;

function fail(message: string): { ok: false; message: string } {
  return { ok: false, message };
}

export function isSlackId(raw: unknown): raw is string {
  return typeof raw === "string" && SLACK_ID.test(raw);
}

export function checkSlackId(raw: unknown, field: string): Check<string> {
  return isSlackId(raw) ? { ok: true, value: raw } : fail(`${field} must be a Slack id`);
}

// A person's Slack id (U or W). The memory, style and admin fields take people only, never a channel.
export function checkPersonSlackId(raw: unknown, field: string): Check<string> {
  return typeof raw === "string" && PERSON_ID.test(raw) ? { ok: true, value: raw } : fail(`${field} must be a person's Slack id`);
}

// A channel's Slack id (C or G). The summaries take channels only.
export function checkChannelSlackId(raw: unknown, field: string): Check<string> {
  return typeof raw === "string" && CHANNEL_ID.test(raw) ? { ok: true, value: raw } : fail(`${field} must be a channel's Slack id`);
}

// A query string with only the named keys, so a misspelt parameter is refused the way a misspelt body field is.
export function checkQueryKeys(url: URL, allowed: readonly string[]): Check<true> {
  for (const key of Array.from(new Set(url.searchParams.keys()))) {
    if (!allowed.includes(key)) return fail(`unknown query parameter: ${key.slice(0, 40)}`);
  }
  return { ok: true, value: true };
}

export function checkSlackTs(raw: unknown, field: string): Check<string> {
  return typeof raw === "string" && SLACK_TS.test(raw) ? { ok: true, value: raw } : fail(`${field} must be a Slack message timestamp`);
}

// Ids in our own tables (cuid-like). Anything else is refused before it reaches a query.
export function checkRouteId(raw: unknown, field: string): Check<string> {
  return typeof raw === "string" && ROUTE_ID.test(raw) ? { ok: true, value: raw } : fail(`${field} is not a valid id`);
}

// Short machine codes such as "channel_not_found". Lower case, no spaces.
export function checkCode(raw: unknown, field: string): Check<string> {
  return typeof raw === "string" && CODE.test(raw) ? { ok: true, value: raw } : fail(`${field} must be a short lower-case code`);
}

// Trimmed text, at most `max` characters (code points, so an emoji counts once).
export function checkText(raw: unknown, field: string, max: number, required: boolean): Check<string> {
  if (typeof raw !== "string") return fail(`${field} must be text`);
  const value = raw.trim();
  if (required && value === "") return fail(`${field} is required`);
  if (Array.from(value).length > max) return fail(`${field} must be at most ${max} characters`);
  return { ok: true, value };
}

export function checkOptionalText(raw: unknown, field: string, max: number): Check<string | null | undefined> {
  if (raw === undefined) return { ok: true, value: undefined };
  if (raw === null) return { ok: true, value: null };
  const text = checkText(raw, field, max, false);
  if (!text.ok) return text;
  return { ok: true, value: text.value === "" ? null : text.value };
}

export function checkOptionalSlackId(raw: unknown, field: string): Check<string | null | undefined> {
  if (raw === undefined || raw === null) return { ok: true, value: raw };
  return checkSlackId(raw, field);
}

export function checkEnum<T extends string>(raw: unknown, field: string, values: readonly T[]): Check<T> {
  return values.includes(raw as T) ? { ok: true, value: raw as T } : fail(`${field} must be one of ${values.join(", ")}`);
}

export function checkBool(raw: unknown, field: string): Check<boolean> {
  return typeof raw === "boolean" ? { ok: true, value: raw } : fail(`${field} must be true or false`);
}

export function isNonEmptyBatch(raw: unknown, max: number): raw is unknown[] {
  if (!Array.isArray(raw)) return false;
  return raw.length >= 1 && raw.length <= max;
}

export function optionalWith<T>(raw: unknown, check: (raw: unknown) => Check<T>): Check<T | undefined> {
  if (raw === undefined) return { ok: true, value: undefined };
  return check(raw);
}

export function nullableWith<T>(raw: unknown, check: (raw: unknown) => Check<T>): Check<T | null> {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  return check(raw);
}

// A plain JSON object with only the named keys. An unknown key is refused so a typo never gets silently dropped.
export function checkFields(body: unknown, allowed: readonly string[]): Check<Record<string, unknown>> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return fail("body must be a JSON object");
  const record = body as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) return fail(`unknown field: ${key.slice(0, 40)}`);
  }
  return { ok: true, value: record };
}

export function queryText(url: URL, name: string, max: number, required = true): Check<string> {
  return checkText(url.searchParams.get(name) ?? "", name, max, required);
}

// Reads the body as JSON. An empty body is `{}` when `optional` is set, otherwise refused.
export async function readJson(request: Request, optional = false): Promise<Check<unknown>> {
  // The stream is counted as it arrives, so an oversized body is cut off without being buffered whole. The limit is in characters,
  // and one character takes up to 4 bytes in UTF-8, so the byte cap is 4 times it and the character count is checked after.
  const bytes = await readCappedBody(request, 4 * MAX_BODY_CHARS);
  if (bytes === null) return fail("body is too large");
  const raw = new TextDecoder().decode(bytes);
  if (raw.length > MAX_BODY_CHARS) return fail("body is too large");
  if (raw.trim() === "") return optional ? { ok: true, value: {} } : fail("body must be JSON");
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return fail("body must be valid JSON");
  }
}

export type TextBodySpec = { field: string; max: number; others?: readonly string[] };
export type TextBody = { text: string; fields: Record<string, unknown> };

// A JSON body whose main field is a required text. `others` names the further keys the body may carry; the route checks them.
export async function readTextBody(request: Request, spec: TextBodySpec): Promise<Check<TextBody>> {
  const body = await readJson(request);
  if (!body.ok) return body;
  const fields = checkFields(body.value, [spec.field, ...(spec.others ?? [])]);
  if (!fields.ok) return fields;
  const text = checkText(fields.value[spec.field], spec.field, spec.max, true);
  if (!text.ok) return text;
  return { ok: true, value: { text: text.value, fields: fields.value } };
}

export function botJson(id: string, body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "x-request-id": id, "cache-control": "no-store" } });
}

export function botError(id: string, status: number, code: string, message?: string): Response {
  return botJson(id, message ? { error: code, message } : { error: code }, status);
}

export function botInvalid(id: string, message: string): Response {
  return botError(id, 400, "invalid_request", message);
}

async function authorise(request: Request, id: string, deps: BotAuthDeps): Promise<Response | null> {
  const result = await requireServiceKey(request, [BOT_SERVICE], deps);
  if (result.ok) return null;
  return result.status === 401 ? botError(id, 401, "unauthorized") : botError(id, 403, "forbidden");
}

// 401 for a missing or unknown key, 403 for a valid key that is not the bot's. Null means the caller may continue.
export async function requireBot(request: Request, deps: BotAuthDeps = {}): Promise<Response | null> {
  return authorise(request, requestId(request), deps);
}

// The auth check, then the per-address and per-route limits. Returns the request id so the route can echo it on its own responses.
export async function botGuard(request: Request, route: string, deps: BotAuthDeps = {}): Promise<{ id: string; denied: Response | null }> {
  const id = requestId(request);
  // The key is checked first. It is a digest compare with no database write (a refused key is audited behind an in-memory throttle),
  // so a flood of wrong or missing keys writes no rate-limit row and cannot use up the address bucket the bot's own calls share.
  const denied = await authorise(request, id, deps);
  if (denied) return { id, denied };
  // Loaded lazily: the limiter needs the database client, which the pure tests must never reach.
  const limits = await import("../rate-limit-db");
  // A ceiling per address for callers that hold the bot key. The bot reaches the site from one address, so this sits well above its
  // normal traffic.
  const address = await limits.checkLimit({ key: `bot-ip:${clientIp(request)}:minute`, limit: BOT_ADDRESS_LIMIT, windowMs: MINUTE_MS });
  if (!address.ok) {
    return { id, denied: Response.json({ error: "rate_limited" }, { status: 429, headers: { ...limits.rateLimitHeaders(address), "x-request-id": id } }) };
  }
  // The route budget is shared by every caller that holds the bot key. Rotating that key is the remedy for a leak.
  const result = await limits.checkLimit({ key: `bot:${route}:minute`, limit: BOT_ROUTE_LIMIT, windowMs: MINUTE_MS });
  if (!result.ok) {
    return { id, denied: Response.json({ error: "rate_limited" }, { status: 429, headers: { ...limits.rateLimitHeaders(result), "x-request-id": id } }) };
  }
  return { id, denied: null };
}
