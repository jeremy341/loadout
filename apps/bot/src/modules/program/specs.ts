// Published quantity keys and their Docs locations. Missing phrases stay unavailable; no fallback values live here.
import type { DocsCitation, DocsSource } from "../../contracts/docs";

export type FactSpec = { key: string; path: string; anchor: string; label: string; pattern: RegExp; provisional?: boolean; textValue?: boolean };

export const FACT_SPECS: readonly FactSpec[] = [
  { key: "ore.per_hour", path: "/docs/progress", anchor: "work", label: "Ore per approved hour", pattern: /Every approved hour earns\s+\*{0,2}(\d[\d,]*) Ore\*{0,2}/i },
  { key: "xp.per_hour", path: "/docs/progress", anchor: "xp", label: "Track XP per approved hour", pattern: /Each approved hour gives\s+\*{0,2}(\d[\d,]*) Track XP\*{0,2}/i },
  { key: "levels.max", path: "/docs/progress", anchor: "levels", label: "Lifetime levels per track", pattern: /Each track has\s+\*{0,2}(\d+) (?:lifetime )?levels/i },
  { key: "levels.hours.lv15", path: "/docs/progress", anchor: "levels", label: "LV.15 approved-hour target", pattern: /LV\.15 is a target of about\s+\*{0,2}(\d+) approved hours/i },
  { key: "levels.hours.lv18", path: "/docs/progress", anchor: "levels", label: "LV.18 approved-hour target", pattern: /LV\.18 about\s+\*{0,2}(\d+) hours/i },
  { key: "levels.hours.lv20", path: "/docs/progress", anchor: "levels", label: "LV.20 approved-hour target", pattern: /LV\.20 about\s+\*{0,2}(\d+) hours/i },
  { key: "discount.lv15", path: "/docs/progress", anchor: "levels", label: "LV.15 discount", pattern: /reaching\s+\*{0,2}(\d+)% at LV\.15/i },
  { key: "discount.lv20", path: "/docs/progress", anchor: "levels", label: "LV.20 discount", pattern: /\*{0,2}(\d+)% at LV\.20/i },
  { key: "req.percent", path: "/docs/requisitions", anchor: "how-you-earn-one", label: "Requisition discount", pattern: /same\s+\*{0,2}extra\s+(\d+)% discount/i },
  { key: "req.min_ore", path: "/docs/requisitions", anchor: "what-one-does", label: "Minimum Requisition price", pattern: /base price must be\s+\*{0,2}(\d+) Ore/i },
  { key: "cap.field", path: "/docs/pricing", anchor: "", label: "Field-only savings cap", pattern: /,?\s+or\s+\*{0,2}(\d+)%\*{0,2}\s+with only a Field Requisition/i },
  { key: "cap.general", path: "/docs/pricing", anchor: "", label: "Combined savings cap", pattern: /\*{0,2}(\d+)%\*{0,2}\s+of the base price\*{0,2}\s+with a General Requisition/i },
  { key: "req.levels", path: "/docs/progress", anchor: "levels", label: "Field Requisition levels", pattern: /levels\s+\*{0,2}(5,\s*8,\s*11,\s*15,\s*18 and 20)\*{0,2} each give/i, textValue: true },
  { key: "era.bonus_percent", path: "/docs/eras", anchor: "bonus", label: "Era Ore bonus", pattern: /earns\s+\*{0,2}(\d+)% extra Ore/i },
  { key: "era.points_per_hour", path: "/docs/eras", anchor: "shared", label: "Era Points per approved hour", pattern: /One approved hour adds\s+\*{0,2}(one|\d+) point/i },
  { key: "apple.multiplier", path: "/docs/prizes", anchor: "laptops", label: "Apple price multiplier", pattern: /working price is\s+\*{0,2}(\d+(?:\.\d+)?) times/i, provisional: true },
];

export function citationFor(spec: FactSpec): DocsCitation {
  return { title: spec.label, path: spec.path, anchor: spec.anchor };
}

export async function sectionBody(docs: DocsSource, spec: FactSpec): Promise<string> {
  return await docs.pageText(spec.path) ?? "";
}
