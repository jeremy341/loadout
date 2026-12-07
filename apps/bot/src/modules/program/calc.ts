// Turns a calculation request and a facts snapshot into the reply shown in chat. Every figure carries the provisional label whenever
// the facts it came from are draft or working values (the Docs are still drafts), a missing fact is never guessed, and each answer
// says its steps in plain words. The model never supplies a figure: chat calls this for a calculation question.
// API: runCalc(input, facts, loadPrizes) -> Slack mrkdwn text, TOO_LARGE for an input that is out of range.
import type { Facts } from "../../contracts/facts";
import type { PrizeFact } from "./facts";
import { formatResult, PROVISIONAL_NOTE } from "./format";
import { levelTarget } from "./levels";
import { calculateOre } from "./ore";
import type { CalcInput } from "./parse";
import { calculatePrice } from "./price";
import { findPrizePrice } from "./prize";
import { calculateXp } from "./xp";

export const TOO_LARGE = "That number is too large to work out. Try a smaller one.";

type Kind<K extends CalcInput["kind"]> = Extract<CalcInput, { kind: K }>;

const STEPS = {
  ore: "Your approved hours times the published Ore rate.",
  oreEra: "Your approved hours times the published Ore rate, plus the published Era bonus.",
  xp: "Your approved hours times the published Track XP rate.",
  level: "The published approved-hour target for that level.",
  price: "The base price, less the published discount and any Requisition discount, up to the published limit.",
} as const;

const value = (facts: Facts, key: string): number | null => {
  const result = facts.get(key)?.value;
  return typeof result === "number" ? result : null;
};

// Provisional when any fact the answer used is a draft or working value.
const provisionalOf = (facts: Facts, keys: readonly string[]): boolean => keys.some((key) => facts.get(key)?.provisional === true);

function ore(input: Kind<"ore">, facts: Facts): string {
  const result = calculateOre({ hours: input.hours, rate: value(facts, "ore.per_hour"), eraEligible: input.era, eraBonusPercent: value(facts, "era.bonus_percent") });
  const provisional = provisionalOf(facts, input.era ? ["ore.per_hour", "era.bonus_percent"] : ["ore.per_hour"]);
  return formatResult({ title: input.era ? "Total Ore with Era bonus" : "Base Ore", value: result.value, unit: "Ore", provisional, steps: input.era ? STEPS.oreEra : STEPS.ore });
}

function xp(input: Kind<"xp">, facts: Facts): string {
  const result = calculateXp({ hours: input.hours, rate: value(facts, "xp.per_hour") });
  return formatResult({ title: `${input.track ?? "Track"} XP`, value: result.value, unit: "Track XP", provisional: provisionalOf(facts, ["xp.per_hour"]), steps: STEPS.xp });
}

function level(input: Kind<"level">, facts: Facts): string {
  const milestones = { 15: value(facts, "levels.hours.lv15") ?? undefined, 18: value(facts, "levels.hours.lv18") ?? undefined, 20: value(facts, "levels.hours.lv20") ?? undefined };
  return formatResult({ title: `LV.${input.level} target`, value: levelTarget({ level: input.level, milestones }), unit: "approved hours", provisional: provisionalOf(facts, [`levels.hours.lv${input.level}`]), steps: STEPS.level });
}

// The level discount must be one the Docs publish, and a cap must be published for the requisition used. Without a
// requisition the field cap is the one that applies (the Docs publish no separate cap for it).
function price(input: Kind<"price">, facts: Facts): string {
  const discount = [value(facts, "discount.lv15"), value(facts, "discount.lv20")].includes(input.discountPercent) ? input.discountPercent : null;
  const capKey = input.requisition === "general" ? "cap.general" : "cap.field";
  const total = calculatePrice({ baseOre: input.baseOre, discountPercent: discount, requisitionPercent: input.requisition === "none" ? 0 : value(facts, "req.percent"), capPercent: value(facts, capKey), minimumOre: value(facts, "req.min_ore") });
  const provisional = provisionalOf(facts, ["discount.lv15", "discount.lv20", "req.percent", "req.min_ore", capKey]);
  return formatResult({ title: "Estimated total", value: total, unit: "Ore", provisional, steps: STEPS.price });
}

function prize(input: Kind<"prize">, prizes: readonly PrizeFact[]): string {
  const found = findPrizePrice(prizes, input.query);
  if (found.status === "found") return formatResult({ title: found.prize.name, value: found.prize.baseOre, unit: "Ore", provisional: found.prize.provisional });
  if (found.status === "unpriced") return `*${found.name}:* no single price is published yet\n_${PROVISIONAL_NOTE}_`;
  if (found.status === "ambiguous") return `More than one prize matches that. Which one do you mean? ${found.names.join("; ")}${found.more ? `; and ${found.more} more` : ""}.`;
  return "I could not find a prize with that name in the published list.";
}

export async function runCalc(input: CalcInput, facts: Facts, loadPrizes: () => Promise<PrizeFact[]>): Promise<string> {
  if (input.kind === "invalid") return TOO_LARGE;
  if (input.kind === "ore") return ore(input, facts);
  if (input.kind === "xp") return xp(input, facts);
  if (input.kind === "level") return level(input, facts);
  if (input.kind === "price") return price(input, facts);
  return prize(input, await loadPrizes());
}
