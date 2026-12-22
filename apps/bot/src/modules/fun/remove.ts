// The Remove button under a posted roast. The asker, the person roasted or a helper can remove it; anyone else is told no.
// API: removeRoast(env, body, action).
import { FUN_TEXT } from "./rules";
import { copy, type Env } from "./shared";

type Press = { clicker: string; channel: string; ts: string; requester: string; target: string };

type PressBody = { user?: { id?: string }; channel?: { id?: string }; container?: { channel_id?: string; message_ts?: string }; message?: { ts?: string } };

const firstText = (...values: (string | undefined)[]): string => values.find((v) => v !== undefined && v !== "") ?? "";

// Where the pressed message is: its channel and timestamp, from the press or the message container.
function pressedMessage(b: PressBody): { channel: string; ts: string } {
  return { channel: firstText(b.channel?.id, b.container?.channel_id), ts: firstText(b.message?.ts, b.container?.message_ts) };
}

function readPress(body: unknown, action: unknown): Press | null {
  const b = (body ?? {}) as PressBody;
  const value = (action as { value?: unknown } | undefined)?.value;
  if (typeof value !== "string" || !b.user?.id) return null;
  const [requester = "", target = ""] = value.split(":");
  const { channel, ts } = pressedMessage(b);
  const complete = [requester, target, channel, ts].every((part) => part !== "");
  return complete ? { clicker: b.user.id, channel, ts, requester, target } : null;
}

async function removePressed(env: Env, press: Press): Promise<void> {
  const allowed = press.clicker === press.requester || press.clicker === press.target || (await env.ctx.isHelper(press.clicker));
  const note = async (text: string) => {
    await env.web.ephemeral({ channel: press.channel, user: press.clicker, text: copy(text) });
  };
  if (!allowed) return note(FUN_TEXT.removeDenied);
  const removed = await env.web.remove(press.channel, press.ts);
  await note(removed.ok ? FUN_TEXT.removed : FUN_TEXT.removeFailed);
}


// The Remove button. A press that cannot be read is ignored.
export async function removeRoast(env: Env, body: unknown, action: unknown): Promise<void> {
  const press = readPress(body, action);
  if (press) await removePressed(env, press);
}
