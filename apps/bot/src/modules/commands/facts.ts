// The /loadout-fact handler (wave 2, W2.1). Admins add and remove community facts; helpers and admins list them. Every reply is private.
// Before the site gets a fact, the safeguarding screen runs: a hit goes to the safeguarding route, and nothing is stored or said about
// the fact. Then the contact, link and address rules run (facts-rules.ts). A refused fact is never sent.
// A reply says a change was made only when the site confirmed it. When the outcome is unknown (a timeout, a network error, a bad answer)
// it says so and points to the list. Refused and failed attempts are audited with a code; the fact text never goes into the audit or a log.
// API: createFactCommand(deps?) -> handler({ command, reply, ctx }); deps = { screen, safeguard }. Without deps, adding is refused.
import { reasonOf, recordStaffAction } from "../../audit";
import type { Safeguard, Screen } from "../../contracts/safety";
import { escapeText, mrkdwn, userText, type SafeText, type SlashReply } from "../../slack/egress";
import type { AuditAction, Ctx } from "../../types";
import { FACT_USAGE, factListText, factScreenProblem, factVerb, parseFactCommand, plainFactText } from "./facts-rules";

export type FactDeps = { screen: Screen; safeguard: Safeguard };
export type FactArgs = { command: { text: string; user_id: string; channel_id: string }; reply: SlashReply; ctx: Ctx };
export type FactHandler = (args: FactArgs) => Promise<void>;

const FACTS_OFF = escapeText("Community facts are switched off.");
const ADMIN_ONLY = escapeText("Only admins can add or remove community facts.");
const HELPERS_ONLY = escapeText("Only helpers can list community facts.");
const NO_SCREEN = escapeText("Community facts cannot be added here right now. Nothing was changed.");
const LIST_UNAVAILABLE = escapeText("I could not read the community facts right now. Try again later.");
const UNKNOWN_OUTCOME = escapeText("I could not confirm whether that change was saved. Run /loadout-fact list before you try again.");

// What a refused or failed write means, by the site's code. A line says "Nothing was changed" only where the site refused before any write.
const WRITE_FAILURES = new Map<string, SafeText>([
  ["facts_full", escapeText("The community facts are full (50). Remove one before you add another. Nothing was changed.")],
  ["forbidden", escapeText("The platform's admin list does not include you, so it cannot change the community facts. Nothing was changed.")],
  ["admin_list_not_configured", escapeText("The platform has no admin list set, so it cannot change the community facts. Nothing was changed. Tell the owner.")],
  ["store_unavailable", escapeText("The platform could not save that. Nothing was changed. Try again in a moment.")],
  ["not_found", escapeText("No fact has that id. Nothing was changed. Run /loadout-fact list to see the ids.")],
  ["invalid_request", escapeText("The platform did not accept that. Nothing was changed.")],
]);

// The audit line for a refused or failed attempt. The actor is the person who asked; the reason is a short code, never the text.
function audit(ctx: Ctx, adminId: string, action: AuditAction, outcome: { result: "denied" | "error"; reason: string }): void {
  void recordStaffAction(ctx.site, ctx.log, { actorSlackId: adminId, actorKind: "staff", action, ...outcome });
}

// One site write. The reply is the confirmation only when the write returned; a failure is audited and answered by its code.
async function sendWrite<T>(args: FactArgs, action: AuditAction, write: () => Promise<T>, confirmed: (value: T) => SafeText): Promise<void> {
  const { command, reply, ctx } = args;
  try {
    const value = await write();
    await reply({ text: confirmed(value) });
  } catch (err) {
    const code = reasonOf(err);
    audit(ctx, command.user_id, action, { result: code === "forbidden" ? "denied" : "error", reason: code });
    await reply({ text: WRITE_FAILURES.get(code) ?? UNKNOWN_OUTCOME });
  }
}

async function addFact(args: FactArgs, deps: FactDeps | undefined, text: string): Promise<void> {
  const { command, reply, ctx } = args;
  if (!deps) {
    if (ctx.config.communityFactsEnabled) ctx.log.warn("facts.screen_missing");
    await reply({ text: ctx.config.communityFactsEnabled ? NO_SCREEN : FACTS_OFF });
    return;
  }
  const hit = deps.screen(text);
  if (hit.hit) {
    // The person is answered privately by the safeguarding route, and the leads are told. Nothing is stored and nothing more is said.
    await deps.safeguard.handle({ userId: command.user_id, channelId: command.channel_id, dm: false, kind: hit.kind, reply: (t) => reply({ text: t }) });
    audit(ctx, command.user_id, "fact_added", { result: "denied", reason: "safeguard" });
    return;
  }
  if (!ctx.config.communityFactsEnabled) {
    await reply({ text: FACTS_OFF });
    return;
  }
  const problem = factScreenProblem(text, ctx.config.siteBaseUrl);
  if (problem !== null) {
    await reply({ text: escapeText(problem) });
    audit(ctx, command.user_id, "fact_added", { result: "denied", reason: "screened" });
    return;
  }
  await sendWrite(args, "fact_added", () => ctx.site.addServerFact(command.user_id, text), (added) => mrkdwn`Added the fact as ${userText(added.id, { oneLine: true, max: 64 })}.`);
}

async function removeFact(args: FactArgs, id: string): Promise<void> {
  const { command, ctx } = args;
  await sendWrite(args, "fact_removed", () => ctx.site.removeServerFact(command.user_id, id), () => mrkdwn`Removed the fact ${userText(id, { oneLine: true, max: 64 })}.`);
}

// Admins only. The bot's own admin check comes first, so a person who is not an admin learns nothing from a usage line.
async function changeFact(args: FactArgs, deps: FactDeps | undefined, verb: "add" | "remove"): Promise<void> {
  const { command, reply, ctx } = args;
  if (!ctx.isAdmin(command.user_id)) {
    if (!ctx.config.communityFactsEnabled) {
      await reply({ text: FACTS_OFF });
      return;
    }
    audit(ctx, command.user_id, verb === "add" ? "fact_added" : "fact_removed", { result: "denied", reason: "not_admin" });
    await reply({ text: ADMIN_ONLY });
    return;
  }
  const parsed = parseFactCommand(command.text);
  if (parsed?.verb === "add") await addFact(args, deps, plainFactText(parsed.text));
  else if (parsed?.verb === "remove") await removeFact(args, parsed.id);
  else await reply({ text: ctx.config.communityFactsEnabled ? escapeText(FACT_USAGE) : FACTS_OFF });
}

// Helpers and admins (isHelper counts admins). A failed read says so; it never shows part of the list.
async function listFacts({ command, reply, ctx }: FactArgs): Promise<void> {
  if (!(await ctx.isHelper(command.user_id))) {
    await reply({ text: HELPERS_ONLY });
    return;
  }
  try {
    await reply({ text: factListText(await ctx.site.listServerFacts()) });
  } catch (err) {
    ctx.log.warn("facts.list_failed", { code: reasonOf(err) });
    await reply({ text: LIST_UNAVAILABLE });
  }
}

export function createFactCommand(deps: FactDeps | undefined): FactHandler {
  return async (args) => {
    const verb = factVerb(args.command.text);
    if (!args.ctx.config.communityFactsEnabled && verb !== "add") {
      await args.reply({ text: FACTS_OFF });
      return;
    }
    if (verb === null) {
      await args.reply({ text: escapeText(FACT_USAGE) });
      return;
    }
    if (verb === "list") await listFacts(args);
    else await changeFact(args, deps, verb);
  };
}
