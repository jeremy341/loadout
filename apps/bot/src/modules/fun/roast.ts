// /loadout-roast: a friendly, model-written roast of the asker or a mentioned member, posted in the channel with a Remove button that
// the asker, the person roasted or a helper can use. The model gets no name, id or stored fact, only whether it is the asker.
// API: createRoast() -> Handler. The Remove button is in remove.ts.
import { createWindowLimiter } from "../../limits";
import type { SlackBlock } from "../../slack/app";
import { mention, mrkdwn, userText, type SafeText } from "../../slack/egress";
import { TOO_MANY_COMMANDS_TEXT, parseMentionId } from "../commands/rules";
import { FUN_TEXT, ROAST_REMOVE_ACTION, ROAST_SYSTEM, roastPrompt } from "./rules";
import { checked, copy, postsAllowed, type Command, type Env, type Handler } from "./shared";

const ROAST_MAX_TOKENS = 120;
// One roast a person a minute, on top of the shared command limit, so a channel cannot be flooded with them.
const ROAST_COOLDOWN_MS = 60_000;

type Target = { ok: true; id: string } | { ok: false; text: SafeText };

async function roastTarget(env: Env, command: Command): Promise<Target> {
  const text = command.text.trim();
  if (text === "") return { ok: true, id: command.user_id };
  const target = parseMentionId(text);
  if (target === null) return { ok: false, text: copy(FUN_TEXT.roastUsage) };
  if (target === command.user_id) return { ok: true, id: target };
  const info = await env.web.userInfo(target);
  return info.ok && !info.value.bot && target !== "USLACKBOT" ? { ok: true, id: target } : { ok: false, text: copy(FUN_TEXT.roastNotPerson) };
}

function roastBlocks(text: SafeText, value: string): SlackBlock[] {
  return [
    { type: "section", text: { type: "mrkdwn", text } },
    { type: "actions", elements: [{ type: "button", action_id: ROAST_REMOVE_ACTION, value, text: { type: "plain_text", text: FUN_TEXT.removeButton } }] },
  ];
}

// Why a roast cannot be made here and now, or null.
function refusal(env: Env, command: Command): SafeText | null {
  if (!postsAllowed(env.ctx, command.channel_id)) return copy(FUN_TEXT.notHere);
  return env.ctx.ai.enabled() ? null : copy(FUN_TEXT.roastOff);
}

// The roast as it may be posted, or null when the model gave none or the filter refused it.
async function writeRoast(env: Env, command: Command, self: boolean): Promise<string | null> {
  const answer = await env.ctx.ai.call({ lane: "roast", userId: command.user_id, channelId: command.channel_id, system: ROAST_SYSTEM, prompt: roastPrompt(self), maxTokens: ROAST_MAX_TOKENS });
  return answer.ok ? checked(env, answer.text.trim()) : null;
}

function roastText(asker: string, target: string, roast: string): SafeText {
  const body = userText(roast, { max: 400 });
  return asker === target ? mrkdwn`${mention(asker)} asked for a roast: ${body}` : mrkdwn`${mention(asker)} asked me to roast ${mention(target)}: ${body}`;
}

export function createRoast(): Handler {
  const cooldown = createWindowLimiter({ limit: 1, windowMs: ROAST_COOLDOWN_MS });
  return async (env, command, reply) => {
    const refused = refusal(env, command);
    if (refused) return void (await reply({ text: refused }));
    const found = await roastTarget(env, command);
    if (!found.ok) return void (await reply({ text: found.text }));
    if (!cooldown.take(command.user_id, env.ctx.now().getTime())) return void (await reply({ text: copy(TOO_MANY_COMMANDS_TEXT) }));
    const roast = await writeRoast(env, command, found.id === command.user_id);
    if (!roast) return void (await reply({ text: copy(FUN_TEXT.roastNone) }));
    const text = roastText(command.user_id, found.id, roast);
    const posted = await env.web.post({ channel: command.channel_id, text, blocks: roastBlocks(text, `${command.user_id}:${found.id}`) });
    if (!posted.ok) await reply({ text: copy(FUN_TEXT.roastNone) });
  };
}
