// Small helpers shared by the bot's table modules. Pure, apart from newId's random bytes.
// The site's tables store UTC times in "timestamp(3) without time zone" columns (Prisma's default). The bot writes an ISO string cast
// with ::timestamp, which keeps the UTC wall time and ignores the "Z", and reads a time back with iso(column), so no driver or session
// time zone is ever involved. Ids are made here, because Prisma's cuid() default lives in Prisma's client, not in the database.
// API: newId(), iso(column), isoParam(date), clipChars(text, max), clipWithEllipsis(text, max), textArrayParam(items),
//      TEXT_ARRAY_FROM_PARAM(n), textArrayOf(raw).
import { randomBytes } from "node:crypto";

const ID_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";

// A cuid-shaped id: "c", the time in base 36, then 16 random base-36 characters. It matches the site's route id rule
// (letters, digits, "_" and "-", at most 64), so an id made here can be passed to any route or command that takes one.
export function newId(nowMs = Date.now()): string {
  const bytes = randomBytes(16);
  let random = "";
  for (const byte of bytes) random += ID_ALPHABET[byte % 36];
  return `c${nowMs.toString(36)}${random}`;
}

// A SELECT expression that reads a UTC timestamp column back as an ISO string with milliseconds and a Z, like Date.toISOString().
export function iso(column: string): string {
  return `to_char(${column}, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
}

export function isoParam(date: Date): string {
  return date.toISOString();
}

// At most max characters (code points), cut without a mark.
export function clipChars(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length <= max ? text : chars.slice(0, max).join("");
}

// At most max characters, with an ellipsis that counts toward the limit (the site's clipText).
export function clipWithEllipsis(text: string, max: number): string {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  return `${chars.slice(0, Math.max(0, max - 1)).join("")}…`;
}

// Text arrays and JSON values go in as text cast to jsonb (the driver would otherwise encode a string bound to a jsonb parameter a
// second time), and arrays come out as JSON, so no driver array encoding is involved.
export function textArrayParam(items: readonly string[]): string {
  return JSON.stringify(items);
}

export const TEXT_ARRAY_FROM_PARAM = (n: number): string => `ARRAY(SELECT jsonb_array_elements_text($${n}::text::jsonb))`;

export function textArrayOf(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw === "string") {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.map(String) : [];
  }
  return [];
}
