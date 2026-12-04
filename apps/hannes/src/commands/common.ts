// Shared plumbing for the slash-command modules (SPEC §2.1).
//
// Three invariants live here so no individual command has to remember them:
//   * `ack()` before doing anything slow. Slack gives a handler ~3 seconds and retries a
//     command it thinks failed, so a late ack means a duplicate reminder or a duplicate ship.
//   * Every reply is **ephemeral** unless the command is explicitly public. `/hannes-help`,
//     `/hannes-myships` and the memory commands especially: they can contain another person's
//     handle or a builder's project state, and the invoker's channel is public.
//   * A denial is answered in the same words for the same reason, and audited with
//     `result: "denied"`. An admin-only command that fails silently is indistinguishable from
//     a broken one.

import type { RespondFn } from "@slack/bolt";
import type { WebClient } from "@slack/web-api";
import { app } from "../slack/app.js";
import { audit } from "../audit.js";
import { isAdmin, isHelper } from "../slack/access.js";
import { BRAND, PROGRAM } from "../config.js";
import { escapeMrkdwn, truncate } from "../slack/escape.js";

/**
 * Only the three things the helpers need. Bolt's full middleware type is deliberately NOT
 * used here: handlers destructure `{ command, respond, client }` and hand that object to
 * `say`, so the shared type has to be the structural subset, not the whole argument bag.
 * Slack's own types still shape it — `command` mirrors `SlashCommand`'s fields and `respond`
 * is Bolt's `RespondFn`.
 */
export interface Cmd {
  command: {
    channel_id: string;
    user_id: string;
    text?: string;
    trigger_id?: string;
    response_url?: string;
    command?: string;
  };
  respond: RespondFn;
  client: WebClient;
  /** Handlers pass their destructure straight through; the helpers never call `ack`. */
  ack?: unknown;
}

/** The prefix is config, so a rename is one env value, not a find-and-replace. */
export const PREFIX = BRAND.commandPrefix;

export function cmdName(name: string): string {
  return `${PREFIX}${name}`;
}

/** Ephemeral by default: a command's answer goes to the person who typed it. */
export async function say(c: Cmd, text: string, opts: { inChannel?: boolean; threadTs?: string } = {}): Promise<void> {
  try {
    await c.respond({ text, response_type: opts.inChannel ? "in_channel" : "ephemeral", ...(opts.threadTs ? { thread_ts: opts.threadTs } : {}) } as never);
  } catch (e) {
    // `respond` fails when the interaction is older than Slack's window. Post it instead of
    // losing the answer, in the channel the command came from.
    console.error(`[commands] respond failed, falling back to postMessage:`, (e as Error).message);
    await c.client.chat
      .postMessage({ channel: c.command.channel_id, thread_ts: opts.threadTs, text })
      .catch(() => {});
  }
}

export const DENY_HELPER = `That command is for ${PROGRAM.name} helpers. If you think you should be one, ask in the help channel.`;
export const DENY_ADMIN = `Only ${BRAND.name} admins can do that.`;

/**
 * Gate a command. `deny` is audited by the caller's own action name so the audit log says
 * which command was refused, not just that something was.
 */
export async function requireHelper(c: Cmd, action: string): Promise<boolean> {
  if (await isHelper(c.command.user_id)) return true;
  void audit({ action, slackId: c.command.user_id, result: "denied" }, isAdmin(c.command.user_id));
  await say(c, DENY_HELPER);
  return false;
}

export async function requireAdmin(c: Cmd, action: string): Promise<boolean> {
  if (isAdmin(c.command.user_id)) return true;
  void audit({ action, slackId: c.command.user_id, result: "denied" }, false);
  await say(c, DENY_ADMIN);
  return false;
}

/** `<@U123>` or a bare id. Commands that act on a person must not guess. */
export function mentionedUser(text: string): string | null {
  const m = text.match(/<@(U[A-Z0-9]+)(?:\|[^>]*)?>/);
  if (m) return m[1];
  const bare = text.trim().match(/^(U[A-Z0-9]{6,})$/);
  return bare ? bare[1] : null;
}

/** One-line usage, phrased as what to type rather than what went wrong. */
export function usage(name: string, args: string, example: string): string {
  return `Usage: \`${cmdName(name)} ${args}\` — e.g. \`${cmdName(name)} ${example}\``;
}

/** Render a bullet list with a heading, escaped so user text can't fake Slack markup. */
export function list(heading: string, items: string[], foot?: string): string {
  const body = items.length ? items.map((i) => `• ${i}`).join("\n") : "_nothing to show_";
  return `*${heading}*\n${body}${foot ? `\n\n${foot}` : ""}`;
}

export function safe(s: unknown, max = 400): string {
  return escapeMrkdwn(truncate(String(s ?? ""), max));
}

/** A command that needs the database says which part is missing, not "error". */
export function dbOff(extra = ""): string {
  return `${BRAND.name} has no database connection right now, so that isn't available.${extra ? ` ${extra}` : ""}`;
}

export { app };
