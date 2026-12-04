import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { extractFacts, type Facts } from "../../src/loadout/facts.js";

// Recorded copies of the doc sections the fact extractor reads.
//
// Every test in this directory runs offline and without a database (SPEC §9). That is a hard
// requirement, not a convenience: a unit test that fetches loadout.dino.icu changes its own result
// whenever somebody rewords a page, and a suite that fails for reasons outside the repo gets
// ignored. So the corpus is *recorded* — `recorded-sections.json` was produced by
// `npm run docs:probe`'s fetch path on the date stored inside it.
//
// The live-phrasing counterpart is the probe itself. These fixtures prove the code is right about
// the text; the probe proves the text is still what the code expects.

interface Recorded {
  recordedAt: string;
  sections: Record<string, string>;
  html: Record<string, string>;
}

const HERE = dirname(fileURLToPath(import.meta.url));
const recorded = JSON.parse(readFileSync(join(HERE, "recorded-sections.json"), "utf8")) as Recorded;

export const RECORDED_AT = recorded.recordedAt;

/** The body for a fact url such as `/docs/progress#work`, or "" as if the page were missing. */
export function sectionBody(url: string): string {
  const key = url.replace(/^\/docs\//, "");
  return recorded.sections[key] ?? "";
}

export function pageHtml(slug: string): string {
  return recorded.html[slug] ?? "";
}

export const recordedSections = recorded.sections;

/** Run the real extractor over the recorded corpus. */
export function recordedFacts(): Promise<Facts> {
  return extractFacts(async (url) => sectionBody(url), async (slug) => pageHtml(slug));
}

/**
 * A fact table built from explicit values, for the calculators.
 *
 * Hand-written rather than derived from the fixtures because a calculator test needs to state the
 * *shape* it is probing (a missing key, an unusual cap) and pinning those to real doc text would
 * make the test change when the docs do.
 */
export function factsWith(values: Record<string, number | number[] | null>, urls: Record<string, string> = {}): Facts {
  const map = new Map<string, { value: number | number[] | null; available: boolean; url: string }>();
  for (const [key, value] of Object.entries(values)) map.set(key, { value, available: value !== null, url: urls[key] ?? `/docs/${key.split(".")[0]}` });
  return { values: map, catalog: [], indexHash: "test", extractedAt: Date.now() };
}

/** The rates the live docs carried when this fixture was recorded (SPEC §0.5: citable ones only). */
export const LIVE_FACTS: Record<string, number | number[] | null> = {
  "ore.per_hour": 10,
  "xp.per_hour": 10,
  "levels.max": 20,
  "levels.hours.15": 178,
  "levels.hours.18": 236,
  "levels.hours.20": 275,
  "levels.hours.15.two_tracks": 356,
  "discount.lv15": 0.15,
  "discount.lv20": 0.2,
  "req.levels": [5, 8, 11, 15, 18, 20],
  "req.count_per_track": 6,
  "req.percent": 0.1,
  "req.min_base_ore": 400,
  "cap.field_only": 0.3,
  "cap.with_general": 0.4,
  "era.bonus_percent": 0.1,
  "era.points_per_hour": 1,
  "ship.resubmit_min_hours": 5,
  "journal.hours_per_entry": 8,
  "apple.multiplier": 1.25,
};
