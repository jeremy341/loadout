// Parses forgiving user input into a typed calculator request. Numbers are plain decimals only (no hex, exponents, signs or
// Infinity) and every quantity has an upper bound, so a calculator never prints "∞" or NaN.
export type CalcInput =
  | { kind: "ore"; hours: number; era: boolean }
  | { kind: "xp"; hours: number; track?: string }
  | { kind: "level"; level: number }
  | { kind: "price"; baseOre: number; discountPercent: number; requisition: "none" | "field" | "general" }
  | { kind: "prize"; query: string }
  // The input was a number, but outside what the calculators accept.
  | { kind: "invalid"; reason: "too-large" };

export const MAX_HOURS = 100_000;
export const MAX_BASE_ORE = 10_000_000;
export const MAX_PERCENT = 100;
export const MAX_LEVEL = 100;
export const MAX_QUERY_LENGTH = 80;

const TRACKS = new Set(["Tools", "Systems", "Compute", "Hardware"]);
const DECIMAL = /^\d+(?:\.\d+)?$/;

type Read = { ok: true; value: number } | { ok: false; reason: "malformed" | "too-large" };

function read(raw: string | undefined, max: number): Read {
  if (raw === undefined || !DECIMAL.test(raw)) return { ok: false, reason: "malformed" };
  const value = Number(raw);
  return Number.isFinite(value) && value <= max ? { ok: true, value } : { ok: false, reason: "too-large" };
}

function failure(...reads: Read[]): CalcInput | null {
  const bad = reads.find((item) => !item.ok);
  return bad?.reason === "too-large" ? { kind: "invalid", reason: "too-large" } : null;
}

function parseHours(command: string, args: string[]): CalcInput | null {
  const hours = read(args[0], MAX_HOURS);
  if (!hours.ok) return failure(hours);
  if (command === "ore") return { kind: "ore", hours: hours.value, era: args.slice(1).some((part) => /^era$/i.test(part)) };
  const rawTrack = args[1];
  const track = rawTrack ? [...TRACKS].find((item) => item.toLowerCase() === rawTrack.toLowerCase()) : undefined;
  return { kind: "xp", hours: hours.value, ...(track ? { track } : {}) };
}

function parseLevel(args: string[]): CalcInput | null {
  const level = read(args[0], MAX_LEVEL);
  if (!level.ok) return failure(level);
  return Number.isInteger(level.value) ? { kind: "level", level: level.value } : null;
}

function parsePrice(args: string[]): CalcInput | null {
  const base = read(args[0], MAX_BASE_ORE);
  const percent = read(args[1], MAX_PERCENT);
  if (!base.ok || !percent.ok) return failure(base, percent);
  const req = args[2]?.toLowerCase();
  const requisition = req === "general" ? "general" : /^(req|requisition|field)$/.test(req ?? "") ? "field" : "none";
  return { kind: "price", baseOre: base.value, discountPercent: percent.value, requisition };
}

function parsePrize(args: string[]): CalcInput | null {
  const query = args.join(" ");
  return query && query.length <= MAX_QUERY_LENGTH ? { kind: "prize", query } : null;
}

const PARSERS = new Map<string, (args: string[]) => CalcInput | null>([
  ["ore", (args) => parseHours("ore", args)],
  ["xp", (args) => parseHours("xp", args)],
  ["level", parseLevel],
  ["price", parsePrice],
  ["prize", parsePrize],
]);

export function parseCalc(raw: string): CalcInput | null {
  const [kind = "", ...args] = raw.trim().split(/\s+/);
  return PARSERS.get(kind.toLowerCase())?.(args) ?? null;
}
