// Slash commands. Registers the /loadout-* commands except the tools ones (reminders, countdowns, polls), and
// /loadout-fact (community facts, in facts.ts), which shares this module's limiter.
// API: default BotModule { name: "commands", register(app, ctx) }; createCommandsModule(catalog) builds one over a given
// catalog.
// Every command acks first (Slack wants 3 seconds), is limited to 10 uses a minute per person (one count for this module's commands;
// the tools and advisor modules keep their own count at the same limit, and /loadout-calc has its own window), and answers ephemerally
// unless it says otherwise. A failure in one command is logged and answered politely; it never reaches the process.
// A reply that Slack refuses is logged and dropped. It is never retried as a public post (the answer may be private).
// /loadout-help lists the shared command catalog at run time, so commands other modules add later show up.
import { recordStaffAction, reasonOf } from "../../audit";
import { createAvatarCommand, DELETE_ACTION } from "../avatar/command";
import { createWindowLimiter } from "../../limits";
import { getSlackWeb } from "../../slack/app";
import { plainSlackText } from "../../slack/incoming-text";
import { channelRef, createSlashReply, escapeText, joinSafe, mention, mrkdwn, safeLink, userText, type SafeText, type SlashReply } from "../../slack/egress";
import type { AuditAction, BotModule, Ctx } from "../../types";
import { commandCatalog, type CommandCatalog } from "./catalog";
import { createFactCommand } from "./facts";
import { funFact } from "./funfact";
import { filterReply } from "../safety/filter";
import { createShipLog, type ShipLog } from "./shiplog";
import {
  COMMANDS,
  COMMANDS_PER_MINUTE,
  TOO_MANY_COMMANDS_TEXT,
  coinText,
  ensureCommands,
  helpStatsText,
  helpersText,
  randomBit,
  latestShip,
  parseAsk,
  parseMentionId,
  shipMessage,
  statsText,
  validateShipText,
} from "./rules";

type CommandInput = { text: string; user_id: string; channel_id: string; team_id?: string };
type HandlerArgs = { command: CommandInput; reply: SlashReply; ctx: Ctx; ackMs: number; catalog: CommandCatalog; shipLog: ShipLog };
type Handler = (args: HandlerArgs) => Promise<void>;

const SOMETHING_WRONG = escapeText("Something went wrong on my side. Try again in a moment.");
const TOO_MANY = escapeText(TOO_MANY_COMMANDS_TEXT);
// A public /loadout-ask echoes the question in the channel; a long one is cut.
const ASK_ECHO_MAX = 300;
const COULD_NOT_POST = escapeText("I could not post that. Try again in a moment.");
const ADMIN_ONLY = escapeText("Only admins can change the helper list.");
const STATS_HELPERS_ONLY = escapeText("Only helpers can see the ticket counts.");
const STATS_UNAVAILABLE = escapeText("The ticket counts are unavailable right now. Try again later.");

// Fixed wording written in this file. It is escaped too, so a usage line such as "<question>" shows as typed.
const copy = (text: string): SafeText => escapeText(text);

async function help({ reply, catalog }: HandlerArgs): Promise<void> {
  await reply({ text: copy(catalog.helpText()) });
}

async function ping({ reply, ctx, ackMs }: HandlerArgs): Promise<void> {
  // The site call is the cheapest read the site offers; its timing is the site round trip.
  const t0 = Date.now();
  let site = "unreachable";
  try {
    await ctx.site.listHelpers();
    site = `${Date.now() - t0} ms`;
  } catch {
    ctx.log.warn("ping.site_failed");
  }
  await reply({ text: copy(`Slack acknowledged in ${ackMs} ms. Site: ${site}.`) });
}

async function ship({ command, reply, ctx, shipLog }: HandlerArgs): Promise<void> {
  const valid = validateShipText(plainSlackText(command.text));
  if (!valid.ok) {
    await reply({ text: copy(valid.error) });
    return;
  }
  const latest = latestShip(await ctx.site.approvedShips(command.user_id));
  if (!latest) {
    await reply({ text: copy("You need an approved ship before you can post one.") });
    return;
  }
  const posted = await ctx.say({ channel: command.channel_id, text: shipMessage(command.user_id, latest, valid.text) });
  // The log line is written in the background: it never delays or changes the reply below.
  if (posted) void shipLog.record(command.user_id, ctx.now());
  await reply({ text: posted ? copy("Posted.") : COULD_NOT_POST });
}

// "/loadout-lastship" shows your own latest approved ship; "/loadout-lastship @member" shows theirs. Anything else gets the usage line.
async function lastShip({ command, reply, ctx }: HandlerArgs): Promise<void> {
  const text = command.text.trim();
  const target = text === "" ? command.user_id : parseMentionId(text);
  if (target === null) {
    await reply({ text: copy("Use: /loadout-lastship, or /loadout-lastship @member for someone else's.") });
    return;
  }
  const own = target === command.user_id;
  const latest = await ctx.site.lastShip(target);
  if (!latest) {
    await reply({ text: own ? copy("You have no approved ships yet.") : mrkdwn`${mention(target)} has no approved ships yet.` });
    return;
  }
  const lead = own ? copy("Your latest approved ship:") : mrkdwn`${mention(target)}'s latest approved ship:`;
  await reply({ text: joinSafe([mrkdwn`${lead} ${userText(latest.title, { oneLine: true })}`, safeLink(latest.url)], " ") });
}

const ASK_OFF = "Docs answers are turned off.";
const ASK_USAGE = "Use: /loadout-ask <question>, or /loadout-ask public <question> to post it in the channel.";

function notInDocs(ctx: Ctx): SafeText {
  const where = ctx.config.helpChannelId ? mrkdwn`A helper can help in ${channelRef(ctx.config.helpChannelId)}. Post your question there.` : copy("A helper can answer that.");
  return mrkdwn`I could not find that in the docs. ${where}`;
}

// The answer text is a model's or the docs' words, so it is escaped. Doc citations are site paths ("/docs/ore") and get
// the site base URL; the links are shown only when they are plain https.
function answerBody(answer: { text: string; links: string[] }, siteBaseUrl: string): SafeText {
  const base = siteBaseUrl.replace(/\/+$/, "");
  const links = answer.links.slice(0, 3).map((l) => safeLink(l.startsWith("/") ? `${base}${l}` : l));
  return joinSafe([userText(answer.text), ...links]);
}

// A public answer repeats the question in the channel, and the asker is told privately whether it was posted.
async function postAnswer({ command, reply, ctx }: HandlerArgs, question: string, body: SafeText): Promise<void> {
  const echo = userText(question, { oneLine: true, defangDomains: true, max: ASK_ECHO_MAX });
  const posted = await ctx.say({ channel: command.channel_id, text: mrkdwn`${mention(command.user_id)} asked: ${echo}\n${body}` });
  await reply({ text: posted ? copy("Posted.") : COULD_NOT_POST });
}

async function ask(args: HandlerArgs): Promise<void> {
  const { command, reply, ctx } = args;
  const parsed = parseAsk(plainSlackText(command.text));
  if (!parsed) {
    await reply({ text: copy(ASK_USAGE) });
    return;
  }
  const answer = await ctx.answer(parsed.question, { lane: "ask", userId: command.user_id, channelId: command.channel_id });
  if (!ctx.config.docsAnswersEnabled) {
    await reply({ text: copy(ASK_OFF) });
    return;
  }
  if (!answer || answer.unavailable) {
    await reply({ text: notInDocs(ctx) });
    return;
  }
  const body = answerBody(answer, ctx.config.siteBaseUrl);
  // A notice ("That detail is not published yet.") is not an answer: the asker sees it privately, and it is never posted.
  if (parsed.isPublic && !answer.notice) await postAnswer(args, parsed.question, body);
  else await reply({ text: body });
}

async function stats({ reply, ctx }: HandlerArgs): Promise<void> {
  await reply({ text: statsText(ctx.stats) });
}

async function helpers({ command, reply, ctx }: HandlerArgs): Promise<void> {
  if (!(await ctx.isHelper(command.user_id))) {
    await reply({ text: copy("Only helpers can see the helper list.") });
    return;
  }
  await reply({ text: helpersText(await ctx.site.listHelpers()) });
}

async function coinflip({ reply }: HandlerArgs): Promise<void> {
  await reply({ text: coinText(randomBit()) });
}

async function funfact({ command, reply, ctx }: HandlerArgs): Promise<void> {
  await reply({ text: await funFact(ctx, { userId: command.user_id, channelId: command.channel_id }, filterReply) });
}

// Helpers only. A failed or refused read says so; it never shows part of the numbers.
async function helpStats({ command, reply, ctx }: HandlerArgs): Promise<void> {
  if (!(await ctx.isHelper(command.user_id))) {
    await reply({ text: STATS_HELPERS_ONLY });
    return;
  }
  try {
    const stats = await ctx.site.ticketStats();
    await reply({ text: helpStatsText(stats) });
  } catch (err) {
    ctx.log.warn("helpstats.unavailable", { code: reasonOf(err) });
    await reply({ text: STATS_UNAVAILABLE });
  }
}

const MENTION_USAGE = (verb: string) => copy(`Give one person, as a mention or a member ID, like /loadout-${verb}helper @name or /loadout-${verb}helper U012ABCDEF.`);

// Helper changes are staff actions. The site records a successful change itself, so the bot records only what the site cannot
// see as a change: a refused non-admin and a failed attempt. The audit write runs in the background and never changes the reply.
function helperChange(verb: "add" | "remove"): Handler {
  const action: AuditAction = verb === "add" ? "helper_added" : "helper_removed";
  return async ({ command, reply, ctx }) => {
    const target = parseMentionId(command.text) ?? undefined;
    if (!ctx.isAdmin(command.user_id)) {
      void recordStaffAction(ctx.site, ctx.log, { actorSlackId: command.user_id, actorKind: "staff", action, targetSlackId: target, result: "denied", reason: "not_admin" });
      await reply({ text: ADMIN_ONLY });
      return;
    }
    if (!target) {
      await reply({ text: MENTION_USAGE(verb) });
      return;
    }
    await applyHelperChange(ctx, { verb, action, adminId: command.user_id, target });
    await reply({ text: mrkdwn`${verb === "add" ? copy("Added") : copy("Removed")} ${mention(target)} as a helper.` });
  };
}

async function applyHelperChange(ctx: Ctx, change: { verb: "add" | "remove"; action: AuditAction; adminId: string; target: string }): Promise<void> {
  const { verb, action, adminId, target } = change;
  try {
    if (verb === "add") await ctx.site.addHelper(adminId, target);
    else await ctx.site.removeHelper(adminId, target);
  } catch (err) {
    void recordStaffAction(ctx.site, ctx.log, { actorSlackId: adminId, actorKind: "staff", action, targetSlackId: target, result: "error", reason: reasonOf(err) });
    throw err;
  }
}

const HANDLERS: Record<string, Handler> = {
  "/loadout-help": help,
  "/loadout-ping": ping,
  "/loadout-ship": ship,
  "/loadout-lastship": lastShip,
  "/loadout-ask": ask,
  "/loadout-stats": stats,
  "/loadout-helpers": helpers,
  "/loadout-addhelper": helperChange("add"),
  "/loadout-removehelper": helperChange("remove"),
  "/loadout-coinflip": coinflip,
  "/loadout-funfact": funfact,
  "/loadout-helpstats": helpStats,
};

export function createCommandsModule(catalog: CommandCatalog): BotModule {
  return {
    name: "commands",
    register(app, ctx) {
      ensureCommands(catalog, COMMANDS);
      const shipLog = createShipLog({ channelId: ctx.config.logChannelId, web: getSlackWeb(app.client, ctx.log), log: ctx.log, now: () => ctx.now().getTime() });
      void shipLog.join();
      const limiter = createWindowLimiter({ limit: COMMANDS_PER_MINUTE, windowMs: 60_000 });
      // The pixel avatar is a command of this module (so it shares the limit), and its delete button is registered with the commands.
      const avatar = createAvatarCommand({ web: getSlackWeb(app.client, ctx.log), site: ctx.site, log: ctx.log, fetch: globalThis.fetch, isHelper: ctx.isHelper });
      app.action(DELETE_ACTION, async ({ ack, body, action }) => {
        await ack();
        await avatar.onDelete(body, action);
      });
      // One limiter for every command in this module, so /loadout-fact shares the per-person limit with the rest.
      const handlers: Record<string, Handler> = { ...HANDLERS, "/loadout-fact": createFactCommand(), "/loadout-pixelavatar": avatar.handle };

      for (const [name, handler] of Object.entries(handlers)) {
        app.command(name, async ({ ack, command, respond }) => {
          const t0 = Date.now();
          await ack();
          const ackMs = Date.now() - t0;
          ctx.stats.commandsRun += 1;
          const reply = createSlashReply({ respond, log: ctx.log, name });
          if (!limiter.take(command.user_id, ctx.now().getTime())) {
            await reply({ text: TOO_MANY });
            return;
          }
          try {
            await handler({ command, reply, ctx, ackMs, catalog, shipLog });
          } catch (err) {
            ctx.log.error("command.failed", { name, error: err instanceof Error ? err.name : "unknown" });
            await reply({ text: SOMETHING_WRONG });
          }
        });
      }
    },
  };
}

export default createCommandsModule(commandCatalog);
