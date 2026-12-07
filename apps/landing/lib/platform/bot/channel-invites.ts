// Channel invites: the Slack bot invites a participant to the main channel once their Slack id is first stored, and to the review
// channel on their first submitted ship. Pure: no database; every function has a bun test (channel-invites.test.ts). The queueing
// wrappers are in channel-invites-data.ts. An invite is never a direct message, so the direct message limits never apply to it.
//
// API:
//   CHANNEL_INVITE_PREFIX = "channel-invite:"
//   INVITE_TEXT = "invite"
//   type InviteChannel = "main" | "review"
//   inviteKind(channel) -> string                    "channel-invite:main" or "channel-invite:review"
//   inviteDedupe(channel, personId) -> string        one invite per person and channel
//   channelInvitesOn(env?) -> boolean                LOADOUT_CHANNEL_INVITES is exactly "on"
//   slackIdJustSet(previous, next) -> boolean        the stored Slack id went from empty to set
//   parseBackfillArgs(argv) -> Check<BackfillArgs>   "main" or "review", --apply to queue, and --list to print Slack ids
//   backfillMayApply(args, env?) -> Check<true>      --apply is refused unless LOADOUT_CHANNEL_INVITES is "on"
import type { Check } from "./auth";

export const CHANNEL_INVITE_PREFIX = "channel-invite:";
export const INVITE_TEXT = "invite";
export type InviteChannel = "main" | "review";
export type BackfillArgs = { channel: InviteChannel; apply: boolean; list: boolean };

const CHANNELS: readonly string[] = ["main", "review"];
const USAGE = "usage: backfill-channel-invites.ts <main|review> [--apply] [--list]";

export function inviteKind(channel: InviteChannel): string {
  return `${CHANNEL_INVITE_PREFIX}${channel}`;
}

export function inviteDedupe(channel: InviteChannel, personId: string): string {
  return `${inviteKind(channel)}:${personId}`;
}

export function channelInvitesOn(env: Record<string, string | undefined> = process.env): boolean {
  return env.LOADOUT_CHANNEL_INVITES === "on";
}

export function slackIdJustSet(previous: string | null | undefined, next: string): boolean {
  return !previous && next !== "";
}

function fail(message: string): { ok: false; message: string } {
  return { ok: false, message };
}

export function parseBackfillArgs(argv: readonly string[]): Check<BackfillArgs> {
  const apply = argv.includes("--apply");
  const list = argv.includes("--list");
  const names = argv.filter((arg) => arg !== "--apply" && arg !== "--list");
  if (names.length !== 1 || !CHANNELS.includes(names[0])) return fail(USAGE);
  return { ok: true, value: { channel: names[0] as InviteChannel, apply, list } };
}

export function backfillMayApply(args: Pick<BackfillArgs, "apply">, env: Record<string, string | undefined> = process.env): Check<true> {
  if (!args.apply || channelInvitesOn(env)) return { ok: true, value: true };
  return fail('LOADOUT_CHANNEL_INVITES must be exactly "on" before --apply can queue invites');
}
