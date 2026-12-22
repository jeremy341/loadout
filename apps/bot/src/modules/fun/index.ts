// The joke, roast and slang commands (Pixl bot parity).
// /loadout-joke posts one clean joke from an outside joke service in the channel. /loadout-roast posts a friendly, model-written roast
// of the asker or a member they mention, with a Remove button for the asker, the person roasted or a helper. /loadout-urban explains a
// slang word privately, from an outside slang dictionary cleaned up by the model. Every posted or shown text passes the output filter.
// None of them run in the help channel or a silenced or review channel, apart from the private slang reply.
// API: createFunModule(options) -> BotModule; default export uses the shared catalog, the real fetch and the output filter.
import type { App } from "@slack/bolt";
import type { FilterReply } from "../../contracts/safety";
import { createWindowLimiter, type WindowLimiter } from "../../limits";
import { getSlackWeb } from "../../slack/app";
import { createSlashReply, mrkdwn, userText, type SlashReply } from "../../slack/egress";
import type { BotModule, Ctx } from "../../types";
import { commandCatalog, type CommandCatalog } from "../commands/catalog";
import { COMMANDS_PER_MINUTE, TOO_MANY_COMMANDS_TEXT } from "../commands/rules";
import { filterReply } from "../safety/filter";
import { getJson } from "./http";
import { JOKE_URL, parseJoke } from "./joke";
import { removeRoast } from "./remove";
import { createRoast } from "./roast";
import { FUN_COMMANDS, FUN_TEXT, ROAST_REMOVE_ACTION, SLANG_SYSTEM, parseSlang, parseSlangAnswer, slangPrompt, slangTerm, slangUrl } from "./rules";
import { checked, copy, postsAllowed, type Command, type Env, type Handler } from "./shared";

const SLANG_MAX_TOKENS = 160;

export type FunOptions = { catalog?: CommandCatalog; fetch?: typeof fetch; filter?: FilterReply };

async function joke(env: Env, command: Command, reply: SlashReply): Promise<void> {
  const raw = parseJoke(await getJson(env.fetch, JOKE_URL));
  const text = raw === null ? null : checked(env, raw);
  if (text === null) {
    await reply({ text: copy(FUN_TEXT.jokeNone) });
    return;
  }
  const where = postsAllowed(env.ctx, command.channel_id) ? "in_channel" : "ephemeral";
  await reply({ text: userText(text, { max: 600 }), response_type: where });
}

// A clean meaning of the term, or null: no definitions, the model found none, or the filter refused it.
async function slangMeaning(env: Env, command: Command, term: string): Promise<string | null> {
  const definitions = parseSlang(await getJson(env.fetch, slangUrl(term)));
  if (definitions.length === 0) return null;
  const answer = await env.ctx.ai.call({ lane: "slang", userId: command.user_id, channelId: command.channel_id, system: SLANG_SYSTEM, prompt: slangPrompt(term, definitions), maxTokens: SLANG_MAX_TOKENS });
  const meaning = answer.ok ? parseSlangAnswer(answer.text) : null;
  return meaning === null ? null : checked(env, meaning);
}

async function urban(env: Env, command: Command, reply: SlashReply): Promise<void> {
  if (!env.ctx.ai.enabled()) return void (await reply({ text: copy(FUN_TEXT.slangOff) }));
  const term = slangTerm(command.text);
  if (term === null) return void (await reply({ text: copy(FUN_TEXT.slangUsage) }));
  // A word the output filter would refuse is not looked up at all.
  const clean = checked(env, term) === null ? null : await slangMeaning(env, command, term);
  await reply({ text: clean === null ? copy(FUN_TEXT.slangNone) : mrkdwn`${userText(term, { oneLine: true })}: ${userText(clean, { max: 500 })}` });
}

type Registration = { app: App; env: Env; limiter: WindowLimiter };

function registerCommand({ app, env, limiter }: Registration, name: string, handler: Handler): void {
  const { ctx } = env;
  app.command(name, async ({ ack, command, respond }) => {
    await ack();
    ctx.stats.commandsRun += 1;
    const reply = createSlashReply({ respond, log: ctx.log, name });
    if (!limiter.take(command.user_id, ctx.now().getTime())) return void (await reply({ text: copy(TOO_MANY_COMMANDS_TEXT) }));
    try {
      await handler(env, { text: command.text ?? "", user_id: command.user_id, channel_id: command.channel_id }, reply);
    } catch (err) {
      ctx.log.error("command.failed", { name, error: err instanceof Error ? err.name : "unknown" });
    }
  });
}

export function createFunModule(options: FunOptions = {}): BotModule {
  const catalog = options.catalog ?? commandCatalog;
  return {
    name: "fun",
    register(app: App, ctx: Ctx) {
      for (const info of FUN_COMMANDS) if (!catalog.list().some((item) => item.name === info.name)) catalog.add(info);
      const env: Env = { ctx, web: getSlackWeb(app.client, ctx.log), fetch: options.fetch ?? globalThis.fetch, filter: options.filter ?? filterReply };
      const limiter = createWindowLimiter({ limit: COMMANDS_PER_MINUTE, windowMs: 60_000 });
      const handlers: Record<string, Handler> = { "/loadout-joke": joke, "/loadout-roast": createRoast(), "/loadout-urban": urban };
      for (const [name, handler] of Object.entries(handlers)) registerCommand({ app, env, limiter }, name, handler);
      app.action(ROAST_REMOVE_ACTION, async ({ ack, body, action }) => {
        await ack();
        await removeRoast(env, body, action).catch(() => ctx.log.warn("fun.remove_failed"));
      });
    },
  };
}

export default createFunModule();
