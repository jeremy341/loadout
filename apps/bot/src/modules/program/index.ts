// Program facts and private calculator slash command; all displayed quantities come from DocsSource facts.
import { commandCatalog, type CommandCatalog } from "../commands/catalog";
import { filterReply } from "../safety/filter";
import type { DocsSource } from "../../contracts/docs";
import type { FactsProvider } from "../../contracts/facts";
import { createWindowLimiter } from "../../limits";
import { escapeText, type SlashReply, createSlashReply } from "../../slack/egress";
import type { BotModule, Ctx } from "../../types";
import { runCalc, TOO_LARGE } from "./calc";
import { prizeCatalog } from "./catalog";
import { parseCalc } from "./parse";

export type ProgramDependencies = { docs: DocsSource; facts: FactsProvider };

// Calculators are cheap but each call reads the Docs, so a person gets a modest burst and then a pause.
export const CALC_REQUESTS_PER_WINDOW = 20;
export const CALC_WINDOW_MS = 60_000;
export const RATE_LIMITED_TEXT = "You are using the calculator very quickly. Please wait a minute and try again.";
export const CALC_OFF = "The calculators are turned off.";
export const CALC_USAGE = "Use: /loadout-calc <ore|xp|level|price|prize> … (for example: xp <approved hours> Systems).";

const EVIDENCE_PATHS = ["/docs/progress", "/docs/pricing", "/docs/prizes", "/docs/requisitions", "/docs/eras"];

async function answer(raw: string, deps: ProgramDependencies, ctx: Ctx): Promise<string> {
  const parsed = parseCalc(raw);
  // Neither line carries a program figure, so neither needs the Docs or the output filter.
  if (!parsed) return CALC_USAGE;
  if (parsed.kind === "invalid") return TOO_LARGE;
  const facts = await deps.facts.current();
  const text = await runCalc(parsed, facts, () => prizeCatalog(deps.docs));
  const evidence = await Promise.all(EVIDENCE_PATHS.map((path) => deps.docs.pageText(path)));
  const verdict = filterReply(text, { audience: "addressed", published: facts.published(), retrievedText: evidence.filter(Boolean).join(" "), siteBaseUrl: ctx.config.siteBaseUrl, knownDocPaths: new Set(EVIDENCE_PATHS), allowedUserIds: [], allowedChannelIds: [] });
  return verdict.ok ? verdict.text : "I cannot safely calculate that from the published docs yet.";
}

export function createProgramModule(dependencies: ProgramDependencies, catalog: CommandCatalog = commandCatalog): BotModule {
  return { name: "program", register(app, ctx: Ctx) {
    const limiter = createWindowLimiter({ limit: CALC_REQUESTS_PER_WINDOW, windowMs: CALC_WINDOW_MS });
    catalog.add({ name: "/loadout-calc", usage: "/loadout-calc <ore|xp|level|price|prize> …", summary: "Calculate published program values.", audience: "everyone" });
    app.command("/loadout-calc", async ({ ack, command, respond }) => {
      await ack();
      const reply: SlashReply = createSlashReply({ respond, log: ctx.log, name: "/loadout-calc" });
      if (!ctx.config.calculatorsEnabled) {
        await reply({ text: escapeText(CALC_OFF) });
        return;
      }
      if (!limiter.take(command.user_id ?? "", ctx.now().getTime())) {
        await reply({ text: escapeText(RATE_LIMITED_TEXT) });
        return;
      }
      try {
        await reply({ text: escapeText(await answer(command.text, dependencies, ctx)) });
      } catch (error) {
        ctx.log.warn("program.calc_failed", { error: error instanceof Error ? error.name : "unknown" });
        await reply({ text: escapeText("I could not read the program docs just now.") });
      }
    });
  } };
}

// Production wiring supplies the Docs source and facts through createProgramModule.
const unconfigured: BotModule = { name: "program", register() {} };
export default unconfigured;
