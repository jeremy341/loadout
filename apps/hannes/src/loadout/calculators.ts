// The calculators (SPEC §6.2, §6.3).
//
// THE RULE THAT MAKES THIS FILE DIFFERENT FROM A NORMAL CALCULATOR: no number in
// here is a program fact. `ore.per_hour`, the published level thresholds, the
// published discount points, the requisition percentage, the caps and the prize
// catalog all come from `facts.ts`, which extracts them at runtime from the live
// docs, anchored to a quoted phrase. A calculator whose fact is unavailable says so
// and links the section — it does not fall back to a constant.
//
// That is the concrete advantage over pinning rules in a JSON file, which is what
// the other LOADOUT bot does and exactly how it came to disagree with the site on
// the currency name, the level cap and the Requisition levels.
//
// The second rule, from §6.3, is about what must *not* be computed. Only some
// levels have published hour targets and only two have published discounts.
// Everything between them is answered with a **band** and a label, never an
// interpolation: an invented "LV.17 ≈ 210 hours" is the most damaging thing this bot
// could say, because it looks exactly like the real thing.
//
// THIRD, and the reason the code looks indirect at times: even the *level numbers*
// are not literals here. `discountAnchors()` and `publishedHourLevels()` read them
// back out of the fact key names (`discount.lv15` → 15), so if the docs move a
// published point, the branch conditions and the caveat wording move with it and
// nobody has to remember to edit an `if`.

import { MAX_CALC_HOURS, TRACKS, type Track } from "../config.js";
import { factList, factNumber, factUrl, loadFacts, unavailableKeys, type Facts } from "./facts.js";
import { citeLabel, slackLink } from "../docs/text.js";
import { setPublishedDiscounts } from "../ai/outputFilter.js";

export type CalcStatus = "ok" | "unavailable" | "invalid";

export interface CalcResult {
  status: CalcStatus;
  /** Slack mrkdwn body, ready to post ephemerally. */
  lines: string[];
  /** Section URLs actually relied on, deduped, in order. */
  citations: string[];
  /** Facts that could not be read, with the section to check. */
  unavailable: { key: string; url: string }[];
}

export const PRICE_USAGE = "/hannes-price <item> <level> [or <other-level>] [none|field|general] [apple]";

function cite(...urls: string[]): string {
  return `Sources: ${urls.map((u) => slackLink(u)).join(" · ")}`;
}

function dedupeCites(urls: string[]): string[] {
  const out: string[] = [];
  for (const u of urls) if (u && !out.includes(u)) out.push(u);
  return out;
}

/** Hours to at most 2 decimals, Ore/XP to at most 1, always with separators (§6.2). */
export function fmtHours(n: number): string {
  return trim(n, 2);
}
export function fmtOre(n: number): string {
  return trim(n, 1);
}
function trim(n: number, dp: number): string {
  if (!Number.isFinite(n)) return "—";
  return Number(n.toFixed(dp)).toLocaleString("en-US", { maximumFractionDigits: dp });
}
function pct(fraction: number): string {
  return `${trim(fraction * 100, 1)}%`;
}
/** "LV.16–LV.19" for an inclusive range, used in the "isn't published" caveats. */
function levelRange(low: number, high: number): string {
  return high < low ? `LV.${low}` : `LV.${low}–LV.${high}`;
}

// ─── fact gates ─────────────────────────────────────────────────────────────

/**
 * Hand the published percentages to the output filter, so a reply quoting a real,
 * documented discount is not blocked by the "unpublished number" rule while an
 * invented one still is. Called after every facts load.
 */
export function publishGates(f: Facts): void {
  const pcts: number[] = [];
  for (const [key, v] of f.values) {
    if (!/^discount\.lv\d+$/.test(key) || !v.available || typeof v.value !== "number") continue;
    pcts.push(v.value);
  }
  for (const k of ["req.percent", "cap.field_only", "cap.with_general", "era.bonus_percent"]) {
    const hit = f.values.get(k);
    if (hit?.available && typeof hit.value === "number") pcts.push(hit.value);
  }
  setPublishedDiscounts(pcts);
}

/** The levels the docs publish a discount at, read out of the fact key names. */
export function discountAnchors(f: Facts): { low: number; top: number } | null {
  const levels = [...f.values.keys()]
    .map((k) => /^discount\.lv(\d+)$/.exec(k)?.[1])
    .filter((x): x is string => Boolean(x))
    .map(Number)
    .sort((a, b) => a - b);
  if (levels.length < 2) return null;
  return { low: levels[0], top: levels[levels.length - 1] };
}

/** Levels with a published hour target, likewise derived from key names. */
export function publishedHourLevels(f: Facts): number[] {
  return [...f.values.keys()]
    .map((k) => /^levels\.hours\.(\d+)$/.exec(k)?.[1])
    .filter((x): x is string => Boolean(x))
    .map(Number)
    .sort((a, b) => a - b);
}

// ─── shared input parsing ───────────────────────────────────────────────────

/** Parse and validate the hours argument `/hannes-ore` and `/hannes-level` take. */
export function parseHours(input: string | undefined): { value: number } | { error: string } {
  const raw = (input ?? "").trim();
  if (!raw) return { error: "missing" };
  if (!/^\d+(\.\d+)?$/.test(raw)) return { error: "non_numeric" };
  const n = Number(raw);
  if (n > MAX_CALC_HOURS) return { error: "too_large" };
  return { value: n };
}

const NOT_OPEN = (url: string) =>
  `These are the published rates. The program hasn't opened, so nothing can be earned yet. ${slackLink(url)}`;

function missing(f: Facts, keys: string[]): { key: string; url: string }[] {
  return keys.filter((k) => !f.values.get(k)?.available).map((k) => ({ key: k, url: factUrl(f, k) }));
}

function unavailableLines(items: { key: string; url: string }[]): string[] {
  return [
    "I can't answer that from the docs right now, and I won't use a number from memory.",
    ...items.map((i) => `• ${i.key} — check ${citeLabel(i.url)}`),
    "",
    "If the page changed recently, /hannes-docs refresh will pick it up.",
  ];
}

// ─── /hannes-ore ────────────────────────────────────────────────────────────

export async function calcOre(input: string | undefined): Promise<CalcResult> {
  const parsed = parseHours(input);
  if ("error" in parsed) return oreInvalid(parsed.error);
  const f = await loadFacts();
  publishGates(f);
  const hours = parsed.value;

  const perHour = factNumber(f, "ore.per_hour");
  const unavailable = missing(f, ["ore.per_hour"]);
  if (perHour === null) return { status: "unavailable", lines: unavailableLines(unavailable), citations: [], unavailable };

  const base = hours * perHour;
  if (hours === 0) {
    return {
      status: "ok",
      lines: ["0 approved hours is 0 Ore.", "", cite(factUrl(f, "ore.per_hour"))],
      citations: [factUrl(f, "ore.per_hour")],
      unavailable,
    };
  }

  const lines: string[] = [
    `⛏ ${fmtHours(hours)} approved hours → ${fmtOre(base)} Ore`,
    `   base       ${fmtOre(base)} Ore   (${fmtHours(hours)} h × ${fmtOre(perHour)} Ore/h)`,
  ];
  const cites = [factUrl(f, "ore.per_hour")];

  const eraBonus = factNumber(f, "era.bonus_percent");
  if (eraBonus !== null) {
    cites.push(factUrl(f, "era.bonus_percent"));
    lines.push(`   Era bonus  +${fmtOre(base * eraBonus)} Ore (${pct(eraBonus)}) if you mark the project as an Era project`);
  } else {
    lines.push(`   Era bonus  the percentage isn't readable from ${factUrl(f, "era.bonus_percent")} right now`);
  }
  lines.push(`   total      ${fmtOre(base + base * (eraBonus ?? 0))} Ore`);

  const xpPerHour = factNumber(f, "xp.per_hour");
  if (xpPerHour !== null) {
    cites.push(factUrl(f, "xp.per_hour"));
    lines.push(`   Track XP   ${fmtOre(hours * xpPerHour)} XP, in the one track of the project`);
  }
  const eraPoints = factNumber(f, "era.points_per_hour");
  if (eraPoints !== null) {
    cites.push(factUrl(f, "era.points_per_hour"));
    lines.push(`   Era Points   ${fmtOre(hours * eraPoints)} — a community total, not yours to spend`);
  }
  lines.push("", "No multiplier, no peer score and no bonus on top at launch.", NOT_OPEN("/docs/eligibility#where-things-stand"));
  const citations = dedupeCites([...cites, "/docs/progress#work", "/docs/eligibility#where-things-stand"]);
  lines.push("", cite(...citations));
  return { status: "ok", lines, citations, unavailable };
}

function oreInvalid(kind: string): CalcResult {
  const line =
    kind === "too_large"
      ? `That's above the calculator's range (${fmtHours(MAX_CALC_HOURS)} hours). Bring it to #loadout-help.`
      : kind === "non_numeric"
        ? "Hours have to be a number, decimals allowed — like 120 or 97.5."
        : "Give me a number of approved hours.";
  return { status: "invalid", lines: ["Usage: /hannes-ore 120", line], citations: [], unavailable: [] };
}

// ─── /hannes-xp ─────────────────────────────────────────────────────────────

export function parseTrack(raw: string | undefined): { track: Track } | { error: string } {
  const t = (raw ?? "").trim().toLowerCase();
  if (!t) return { error: "missing" };
  const found = (TRACKS as readonly string[]).find((x) => x === t);
  return found ? { track: found as Track } : { error: "unknown" };
}

export async function calcXp(args: string | undefined): Promise<CalcResult> {
  const [hoursArg, trackArg] = (args ?? "").trim().split(/\s+/);
  const parsed = parseHours(hoursArg);
  if ("error" in parsed) return { status: "invalid", lines: ["Usage: /hannes-xp 120 tools"], citations: [], unavailable: [] };
  const track = parseTrack(trackArg);
  if ("error" in track) {
    return {
      status: "invalid",
      lines: [`Which track? One of: ${TRACKS.join(", ")}.`, "A project has exactly one track, so name that one."],
      citations: ["/docs/tracks#one-project-one-track"],
      unavailable: [],
    };
  }
  const f = await loadFacts();
  publishGates(f);
  const perHour = factNumber(f, "xp.per_hour");
  const unavailable = missing(f, ["xp.per_hour"]);
  if (perHour === null) return { status: "unavailable", lines: unavailableLines(unavailable), citations: [], unavailable };

  const hours = parsed.value;
  const citations = dedupeCites([factUrl(f, "xp.per_hour"), "/docs/progress#levels", "/docs/tracks#one-project-one-track", "/docs/eligibility#where-things-stand"]);
  const lines = [
    `⛏ ${fmtHours(hours)} approved hours → ${fmtOre(hours * perHour)} Track XP in **${track.track}**.`,
    `   ${fmtHours(hours)} h × ${fmtOre(perHour)} XP/h = ${fmtOre(hours * perHour)} XP`,
    "",
    "Level depends on approved hours in one track, not on XP. XP is the score, hours are the ruler.",
    "One project, one track: XP is never split. A board and the service that runs on it are two projects.",
    "",
    NOT_OPEN("/docs/eligibility#where-things-stand"),
    "",
    cite(...citations),
  ];
  return { status: "ok", lines, citations, unavailable };
}

// ─── /hannes-level ──────────────────────────────────────────────────────────

/**
 * The published band, never a guess: which published thresholds the hours clear, and
 * an explicit statement that the docs don't publish a level between them.
 */
export function levelBand(hours: number, f: Facts): { label: string; cites: string[] } {
  const url = "/docs/progress#levels";
  const levels = publishedHourLevels(f);
  const thresholds = levels.map((lv) => ({ lv, hours: factNumber(f, `levels.hours.${lv}`) }));
  if (!thresholds.length || thresholds.some((t) => t.hours === null)) {
    return { label: `The published hour targets aren't readable from ${url} right now, so I won't guess a level.`, cites: [url] };
  }
  const top = thresholds[thresholds.length - 1];
  if (hours >= (top.hours as number)) {
    return {
      label: `LV.${top.lv} is the published top target, at about ${fmtOre(top.hours as number)} approved hours in one track. You are at or above that.`,
      cites: [url],
    };
  }
  const cleared = thresholds.filter((t) => hours >= (t.hours as number));
  const next = thresholds.find((t) => hours < (t.hours as number));
  if (!cleared.length) {
    return {
      label: `Below the first published target. LV.${thresholds[0].lv} is about ${fmtOre(thresholds[0].hours as number)} hours${top.lv !== thresholds[0].lv ? `, LV.${top.lv} about ${fmtOre(top.hours as number)}` : ""}. The thresholds below LV.${thresholds[0].lv} aren't published.`,
      cites: [url],
    };
  }
  const last = cleared[cleared.length - 1];
  const between = next ? ` Between LV.${last.lv} and LV.${next.lv} the docs don't publish a level, so I can't place you more exactly than that.` : "";
  return {
    label: `You clear LV.${last.lv} (about ${fmtOre(last.hours as number)} hours).${next ? ` The next published target is LV.${next.lv}, at about ${fmtOre(next.hours as number)} hours.` : ""}${between}`,
    cites: [url],
  };
}

export async function calcLevel(input: string | undefined): Promise<CalcResult> {
  const parsed = parseHours(input);
  if ("error" in parsed) return { status: "invalid", lines: ["Usage: /hannes-level 200"], citations: [], unavailable: [] };
  const f = await loadFacts();
  publishGates(f);
  const band = levelBand(parsed.value, f);
  const lines = [`⛏ ${fmtHours(parsed.value)} approved hours in one track`, "", band.label, ""];
  const cites = [...band.cites];

  const reqLevels = factList(f, "req.levels");
  const reqCount = factNumber(f, "req.count_per_track");
  const reqUrl = "/docs/requisitions#how-you-earn-one";
  cites.push(reqUrl);
  if (reqLevels?.length) {
    lines.push(`Requisitions come at LV.${reqLevels.join(", LV.")}${reqCount !== null ? `, ${fmtOre(reqCount)} per track` : ""}.`);
    const published = new Set(publishedHourLevels(f));
    const unknown = reqLevels.filter((lv) => !published.has(lv));
    if (unknown.length) lines.push(`The hour thresholds for LV.${unknown.join(", LV.")} aren't published, so I can't tell you when you reach them.`);
  } else {
    lines.push(`The requisition milestone levels aren't readable from ${reqUrl} right now.`);
  }

  const anchors = discountAnchors(f);
  if (anchors) {
    const low = factNumber(f, `discount.lv${anchors.low}`);
    const top = factNumber(f, `discount.lv${anchors.top}`);
    if (low !== null && top !== null) {
      cites.push("/docs/progress#levels");
      lines.push(
        `Permanent track discount: ${pct(low)} at LV.${anchors.low}, ${pct(top)} at LV.${anchors.top}. The percentages for ${levelRange(anchors.low + 1, anchors.top - 1)} aren't published.`,
      );
    }
  }
  const two = factNumber(f, "levels.hours.15.two_tracks");
  if (two !== null) lines.push(`Reaching LV.15 in both tracks is a target of about ${fmtOre(two)} hours.`);
  const max = factNumber(f, "levels.max");
  if (max !== null) {
    lines.push(`Each track has ${fmtOre(max)} lifetime levels. Levels don't reset between Eras.`);
    cites.push("/docs/progress#what-stays-with-you");
  }
  lines.push("", NOT_OPEN("/docs/eligibility#where-things-stand"));
  cites.push("/docs/eligibility#where-things-stand");
  const citations = dedupeCites(cites);
  lines.push("", cite(...citations));
  return { status: "ok", lines, citations, unavailable: [] };
}

// ─── /hannes-price ──────────────────────────────────────────────────────────

export type RequisitionKind = "none" | "field" | "general";

export interface PriceInput {
  baseOre: number;
  level: number;
  requisition: RequisitionKind;
  /** Label used in the output; defaults to "item". */
  item?: string;
  /**
   * The caller's level in a *second* track, for an item that relates to two tracks.
   * The rule is the better of the two, never the sum
   * (`/docs/pricing#when-an-item-relates-to-two-tracks`).
   */
  secondLevel?: number;
  /**
   * A Mac / MacBook / Mac desktop. Hannes may only apply the published ×factor to a
   * comparable non-Apple working price the *caller* supplies. It must never derive an
   * Apple price from a USD figure — the USD→Ore conversion is unpublished (§0.5).
   */
  apple?: boolean;
}

/**
 * `discount(level)` exists only at the published points. Below the first published
 * point the answer is a refusal, not a calculation: a number there would be invented,
 * and it would sit in a message that also carries real citations, which is exactly how
 * a made-up figure gets believed.
 */
export function discountForLevel(level: number, f: Facts): { value: number; caveat?: string } | { refuse: string } {
  const anchors = discountAnchors(f);
  if (!anchors) return { refuse: "The track discount rates aren't readable from /docs/progress#levels right now." };
  const low = factNumber(f, `discount.lv${anchors.low}`);
  const top = factNumber(f, `discount.lv${anchors.top}`);
  if (low === null || top === null) return { refuse: "The track discount rates aren't readable from /docs/progress#levels right now." };
  if (level >= anchors.top) return { value: top };
  if (level >= anchors.low) {
    return {
      value: low,
      caveat: `LV.${anchors.low} rate (${pct(low)}). The percentage for ${levelRange(anchors.low + 1, anchors.top - 1)} isn't published, so this shows the LV.${anchors.low} figure rather than a guess.`,
    };
  }
  return {
    refuse: `The discount for LV.${fmtOre(level)} isn't published. The docs publish ${pct(low)} at LV.${anchors.low} and ${pct(top)} at LV.${anchors.top} and nothing below LV.${anchors.low}, so I can't work this out — see /docs/progress#levels.`,
  };
}

export interface PriceMath {
  base: number;
  level: number;
  discountRate: number;
  levelDiscount: number;
  reqDiscount: number;
  reqPercent: number | null;
  requisition: RequisitionKind;
  reqTicketUnused: boolean;
  reqPercentUnreadable: boolean;
  rawTotal: number;
  cap: number | null;
  capSaving: number | null;
  capBinding: boolean;
  total: number;
  saved: number;
  caveat?: string;
}

/**
 * The pure arithmetic, kept apart from the rendering so the worked check from
 * `/docs/pricing#an-example` can be asserted directly (SPEC §9). Null when
 * `discount(level)` must refuse.
 *
 * base            = catalog[item].base_ore
 * level_discount  = base × discount(level)
 * req_discount    = base × req.percent          (requisition ≠ none)
 * raw_total       = base − level_discount − req_discount
 * cap             = cap.with_general | cap.field_only
 * total           = max(raw_total, base × (1 − cap))
 */
export function priceMath(input: PriceInput, f: Facts): PriceMath | null {
  const base = input.baseOre;
  const level = input.secondLevel !== undefined ? Math.max(input.level, input.secondLevel) : input.level;
  const disc = discountForLevel(level, f);
  if ("refuse" in disc) return null;

  const reqPercent = factNumber(f, "req.percent");
  const reqMin = factNumber(f, "req.min_base_ore");
  const tooCheap = input.requisition !== "none" && reqMin !== null && base < reqMin;
  const reqPercentUnreadable = input.requisition !== "none" && reqPercent === null && !tooCheap;
  const applyReq = input.requisition !== "none" && !tooCheap && reqPercent !== null;

  const levelDiscount = base * disc.value;
  const reqDiscount = applyReq ? base * (reqPercent as number) : 0;
  const rawTotal = base - levelDiscount - reqDiscount;

  const cap = input.requisition === "general" ? factNumber(f, "cap.with_general") : factNumber(f, "cap.field_only");
  const floor = cap === null ? rawTotal : base * (1 - cap);
  const total = Math.max(rawTotal, floor);

  return {
    base,
    level,
    discountRate: disc.value,
    levelDiscount,
    reqDiscount,
    reqPercent,
    requisition: input.requisition,
    reqTicketUnused: tooCheap,
    reqPercentUnreadable,
    rawTotal,
    cap,
    capSaving: cap === null ? null : base * cap,
    capBinding: cap !== null && total > rawTotal,
    total,
    saved: base - total,
    caveat: disc.caveat,
  };
}

export async function calcPrice(args: string): Promise<CalcResult> {
  const parsed = parsePriceArgs(args);
  if ("error" in parsed) return { status: "invalid", lines: [parsed.hint ?? `Usage: ${PRICE_USAGE}`], citations: [], unavailable: [] };
  const f = await loadFacts();
  publishGates(f);
  const input = parsed.input;

  // A level above the published cap is a typo, and pricing "LV.64" would be a
  // confident answer to a question that cannot exist. `levels.max` is a fact, so this
  // check contains no constant.
  const maxLevel = factNumber(f, "levels.max");
  if (maxLevel !== null) {
    const over = [input.level, input.secondLevel].filter((l): l is number => l !== undefined && l > maxLevel);
    if (over.length) {
      return {
        status: "invalid",
        lines: [`LV.${fmtOre(over[0])} is above the top level, which the docs put at ${fmtOre(maxLevel)} per track (/docs/progress#levels).`],
        citations: ["/docs/progress#levels"],
        unavailable: [],
      };
    }
  }

  // `<item>` may be a catalog name or a raw base price. A name that isn't in the
  // catalog is a refusal, not a zero: pricing "0 Ore" answers a question nobody asked.
  if (!Number.isFinite(input.baseOre) || input.baseOre <= 0) {
    const resolved = await resolveBaseOre(input.item ?? "");
    if (resolved === null) {
      return {
        status: "invalid",
        lines: [
          `I can't find "${input.item}" in the published catalog (${slackLink("/docs/prizes#catalog")}), and I won't price an item I can't read a base price for.`,
          `Either name a catalog item or give the base Ore figure: /hannes-price 1000 16 field`,
          "",
          "The item→track mapping isn't published, so which track gates an item belongs in #loadout-help.",
        ],
        citations: ["/docs/prizes#catalog"],
        unavailable: [],
      };
    }
    input.baseOre = resolved;
  }
  return priceFrom(input, f);
}

export function priceFrom(input: PriceInput, f: Facts): CalcResult {
  const name = input.item ?? "item";
  const cites = ["/docs/pricing#how-a-price-is-worked-out", "/docs/prizes#catalog", "/docs/requisitions#what-one-does"];
  const reqMin = factNumber(f, "req.min_base_ore");
  const perHour = factNumber(f, "ore.per_hour");
  const hoursEquivalent =
    perHour !== null
      ? `about ${fmtHours(input.baseOre / perHour)} approved hours`
      : "not computable — the Ore rate isn't readable from /docs/progress#work";

  const appleUrl = "/docs/prizes#laptops";
  const appleFactor = input.apple ? factNumber(f, "apple.multiplier") : null;
  const effective: PriceInput = { ...input };
  const appleLines: string[] = [];
  if (input.apple) {
    cites.push(appleUrl);
    if (appleFactor === null) {
      return {
        status: "unavailable",
        lines: [
          `${name}: base ${fmtOre(input.baseOre)} Ore.`,
          "",
          "The Apple factor isn't readable from /docs/prizes#laptops right now, so I won't apply one from memory.",
          "",
          cite(...dedupeCites(cites)),
        ],
        citations: dedupeCites(cites),
        unavailable: [{ key: "apple.multiplier", url: appleUrl }],
      };
    }
    effective.baseOre = input.baseOre * appleFactor;
    appleLines.push(
      `Apple: the working price is ${fmtHours(appleFactor)} times what another computer costs at that price. A comparable non-Apple base of ${fmtOre(input.baseOre)} Ore → ${fmtOre(input.baseOre * appleFactor)} Ore.`,
      "That factor is applied to a base price *you* supplied. Hannes doesn't convert USD to Ore — that conversion isn't published.",
      "It covers MacBooks and Mac desktops, not iPads and not the Apple Developer Program.",
    );
  }

  const math = priceMath(effective, f);
  if (!math) {
    const refuse = discountForLevel(effective.level, f);
    const citations = dedupeCites(cites);
    return {
      status: "ok",
      lines: [
        `${name}: base ${fmtOre(effective.baseOre)} Ore.`,
        "",
        "refuse" in refuse ? refuse.refuse : "I can't work this out.",
        "",
        `Hours equivalent at the published rate: ${hoursEquivalent}.`,
        "",
        "The item→track mapping isn't published, so this is the base price and the hours only.",
        "",
        cite(...citations),
      ],
      citations,
      unavailable: [],
    };
  }

  const lines: string[] = [`${name} · LV.${fmtOre(math.level)} · requisition: ${math.requisition}`, `base   ${fmtOre(math.base)} Ore`];
  if (appleLines.length) lines.push("", ...appleLines);
  if (effective.secondLevel !== undefined && effective.secondLevel !== input.level) {
    cites.push("/docs/pricing#when-an-item-relates-to-two-tracks");
    lines.push("", `Two tracks: LV.${fmtOre(input.level)} and LV.${fmtOre(effective.secondLevel)}. The rule is the **better** of the two, never the sum.`);
  }
  if (math.reqDiscount > 0) {
    lines.push(`requisition  −${fmtOre(math.reqDiscount)} Ore (${pct(math.reqPercent as number)} of base)  →  ${fmtOre(math.base - math.reqDiscount)} before the level discount`);
  }
  lines.push(`level discount −${fmtOre(math.levelDiscount)} Ore (${pct(math.discountRate)} of base)`);
  if (math.caveat) lines.push("", math.caveat);
  lines.push(`total  ${fmtOre(math.total)} Ore`);
  if (math.cap !== null && math.capSaving !== null) {
    lines.push(
      `cap    ${pct(math.cap)} of base = ${fmtOre(math.capSaving)} Ore saved${
        math.capBinding ? `, so the total is ${fmtOre(math.total)} rather than ${fmtOre(math.rawTotal)}` : ` — you saved ${fmtOre(math.saved)}, so it does not bind`
      }`,
    );
  }
  if (math.reqTicketUnused && reqMin !== null) {
    lines.push("", `A Requisition needs a base price of ${fmtOre(reqMin)} Ore or more. This base is ${fmtOre(math.base)}, so the ticket stays unused and the level discount still applies.`);
  }
  if (math.reqPercentUnreadable) {
    lines.push("", "The Requisition percentage isn't readable from /docs/requisitions#what-one-does right now, so this total is the level discount only.");
  }
  lines.push(
    "",
    "Both discounts come off the base price, never off the reduced subtotal. One Requisition per order.",
    "A specialist level gate is not something a discount gets past.",
    "The item→track mapping isn't published, so you name the track whose level you're claiming.",
  );
  if (input.requisition === "general") {
    lines.push("A General Requisition is not an announced way to earn one — the docs say it is still being considered.");
    // The page that lists how Requisitions are earned names only the per-track Field ones, which is
    // the evidence for "not an announced way to earn one". `#general-requisitions` is not an anchor
    // the site publishes; `npm test` (test/citations.test.ts) is what catches that class of mistake.
    cites.push("/docs/requisitions#how-you-earn-one");
  }
  lines.push("", "Nothing can be ordered yet, and delivery, tax and stock are all still to be confirmed.");
  cites.push("/docs/pricing#still-to-be-confirmed", "/docs/prizes#availability", "/docs/pricing#buying-outside-your-specialty");
  const citations = dedupeCites(cites);
  lines.push("", cite(...citations));
  return { status: "ok", lines, citations, unavailable: [] };
}

interface ParsedPrice {
  input: PriceInput;
}
interface PriceError {
  error: string;
  hint?: string;
}

/**
 * `/hannes-price <item> <level> [or <other-level>] [none|field|general] [apple]`.
 *
 * `<item>` is a catalog name or a raw Ore number (`1000`). The second level is
 * introduced with a connector word so an item whose name ends in a number
 * (`MacBook Air 13`) is never misread as a level.
 */
export function parsePriceArgs(args: string): ParsedPrice | PriceError {
  const parts = (args ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { error: "missing", hint: `Usage: ${PRICE_USAGE}` };

  let secondLevel: number | undefined;
  const orIdx = parts.findIndex((t) => /^(or|and|\/|\+)$/i.test(t));
  if (orIdx >= 0) {
    const secondArg = parts[orIdx + 1] ?? "";
    if (!/^\d{1,2}$/.test(secondArg)) return { error: "bad_level", hint: "After `or`, give your level in the other track: /hannes-price Framework 15 or 18 field" };
    secondLevel = Number(secondArg);
    parts.splice(orIdx, 2);
  }

  let requisition: RequisitionKind = "none";
  let apple = false;
  if (parts[parts.length - 1]?.toLowerCase() === "apple") {
    apple = true;
    parts.pop();
  }
  const ticket = parts[parts.length - 1]?.toLowerCase();
  if (ticket === "none" || ticket === "field" || ticket === "general") {
    parts.pop();
    requisition = ticket;
  }

  const levelArg = parts.pop();
  if (!levelArg) return { error: "no_level", hint: `Usage: ${PRICE_USAGE}` };
  // Syntactic check only. Whether a level is *possible* depends on the published level
  // cap, which is a program fact (§6.1), so `calcPrice` validates it against `levels.max`
  // after loading facts instead of comparing to a constant here.
  if (!/^\d{1,2}$/.test(levelArg)) return { error: "bad_level", hint: "Level must be a whole number, e.g. /hannes-price 1000 16 field" };

  const item = parts.join(" ").trim();
  if (!item) return { error: "no_item", hint: "Name an item, or give its base Ore price." };

  return {
    input: {
      item,
      level: Number(levelArg),
      secondLevel,
      requisition,
      apple,
      // 0 means "not a raw number" — calcPrice resolves it against the catalog.
      baseOre: Number(item.replace(/,/g, "")) || 0,
    },
  };
}

/** Resolve a price argument against the catalog: a raw number, or a fuzzy name. */
export async function resolveBaseOre(item: string): Promise<number | null> {
  const asNumber = Number(item.replace(/[,\s]/g, ""));
  if (Number.isFinite(asNumber) && asNumber > 0) return asNumber;
  const f = await loadFacts();
  const q = item.trim().toLowerCase();
  if (!q) return null;
  const exact = f.catalog.find((r) => r.name.toLowerCase() === q);
  const partial = f.catalog.find((r) => r.name.toLowerCase().includes(q));
  const reverse = f.catalog.find((r) => q.includes(r.name.toLowerCase()));
  return exact ? exact.baseOre : partial ? partial.baseOre : reverse ? reverse.baseOre : null;
}

// ─── /hannes-prize ──────────────────────────────────────────────────────────

export async function calcPrize(search: string | undefined): Promise<CalcResult> {
  const f = await loadFacts();
  publishGates(f);
  const perHour = factNumber(f, "ore.per_hour");
  const catalog = f.catalog;
  const cites = ["/docs/prizes#catalog", "/docs/prizes#availability", "/docs/progress#work"];
  if (!catalog.length || perHour === null) {
    return {
      status: "unavailable",
      lines: ["I can't read the prize table from /docs/prizes#catalog right now, so I won't quote prices from memory."],
      citations: cites,
      unavailable: [{ key: "catalog", url: "/docs/prizes#catalog" }],
    };
  }
  const q = (search ?? "").trim().toLowerCase();
  const matched = q ? catalog.filter((row) => row.name.toLowerCase().includes(q) || q.includes(row.name.toLowerCase())) : catalog;
  const rows = (matched.length ? matched : catalog).map((row) => `• ${row.name} — ${fmtOre(row.baseOre)} Ore ≈ ${fmtHours(row.baseOre / perHour)} approved hours`);
  const lines = [
    q && !matched.length ? `Nothing in the catalog matches "${search}", so here is all of it:` : "Working catalog:",
    "",
    ...rows,
    "",
    "These are working prices, and the hours are the arithmetic on them — not a promise. Nothing can be ordered yet, stock and availability are not confirmed, and the item→track mapping isn't published.",
    "",
    cite(...cites),
  ];
  return { status: "ok", lines, citations: cites, unavailable: [] };
}

/** Every fact the calculators need that is currently unreadable. */
export async function calculatorHealth(): Promise<{ ok: boolean; unavailable: string[] }> {
  const f = await loadFacts();
  const unavailable = unavailableKeys(f);
  return { ok: unavailable.length === 0, unavailable };
}
