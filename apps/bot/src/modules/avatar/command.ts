// The /loadout-pixelavatar command. It makes a pixel-art copy of a member's profile picture (the requester's own, or a member they
// mention) and posts it in an allowed channel, then sends the requester a private note with a delete control. The person who made
// the picture, the member it shows, or a helper can delete it. Who made and who is shown in each picture is kept in memory only
// (requesters.ts), so after a restart only helpers can delete.
// API: createAvatarCommand(deps) -> { handle(args), onDelete(body, action) }; neither rejects. DELETE_ACTION is the button's action id.
//      deps = { web, site, log, fetch, isHelper }. The command is off unless ctx.config.avatarChannelIds lists the channel.
//      Only the workspace's own members are used: bots, deactivated accounts, guests, Slack Connect strangers and other teams are refused.
import { reasonOf, recordStaffAction } from "../../audit";
import { createWindowLimiter } from "../../limits";
import type { MemberProfile, SlackBlock, SlackWeb } from "../../slack/app";
import { escapeText, type SafeText, type SlashReply } from "../../slack/egress";
import { isSilencedChannel, type SilenceSettings } from "../../silence";
import type { Config, Ctx, Logger, SiteClient } from "../../types";
import { downloadAvatar } from "./download";
import { decodePicture, encodePng } from "./image";
import { createRequesterMemory, type RequesterMemory } from "./requesters";
import { boundedPng, parseAvatarRequest, pictureFormat, pictureSize, pixelate, withinPictureLimits, type PixelRequest } from "./rules";

export const DELETE_ACTION = "pixelavatar_delete";

// One use per person per minute (a proposal: the spec gives no figure). At most two pictures are made at once.
const COOLDOWN_MS = 60_000;
const MAX_IN_FLIGHT = 2;
const MEMORY_LIMIT = 500;
const DOWNLOAD_TIMEOUT_MS = 10_000;
const PICTURE_MAX_BYTES = 5 * 1024 * 1024;
const DOWNLOAD_MAX_REDIRECTS = 3;
// Fixed file name and comment: nothing from the member's profile goes into the public post.
const FILE_NAME = "pixel-avatar.png";
const PICTURE_COMMENT = "Pixel avatar";
const MESSAGES = {
  off: "The pixel avatar command is off.",
  notHere: "The pixel avatar command is not on in this channel.",
  usage: "Use: /loadout-pixelavatar [@member] [size], for example /loadout-pixelavatar 12. Without a member it uses your own profile picture. The size is from 2 to 64, and the default is 8.",
  sizeRange: "The size must be a whole number from 2 to 64.",
  cooldown: "Wait a minute before making another pixel avatar.",
  busy: "Another pixel avatar is being made. Try again in a moment.",
  noMember: "I could not find that profile.",
  lookupFailed: "I could not look up that profile. Try again in a moment.",
  notMember: "I can only make a pixel avatar for a current member of this workspace.",
  noPicture: "That profile has no profile picture.",
  tooLarge: "That picture is over 5 MB, so I cannot make a pixel avatar from it.",
  downloadFailed: "I could not download that picture. Try again later.",
  notSlackPicture: "That picture is not one Slack hosts, so I cannot make a pixel avatar from it.",
  format: "I can only read PNG and JPEG pictures.",
  dimensions: "That picture is over 4096 pixels a side, so I cannot make a pixel avatar from it.",
  unreadable: "I could not read that picture.",
  notInChannel: "I am not in this channel. Invite me to it, then try again.",
  missingScope: "I need the files:write permission to post pictures. A workspace admin can add it.",
  postFailed: "I could not post the picture. Try again in a moment.",
  noButton: "The picture is posted, but I could not add the delete button. Ask a helper to remove it if you need to.",
  noteText: "The pixel avatar is posted in this channel. You, the member it shows, or a helper can delete it, with the button below.",
  deleteButton: "Delete picture",
  deleted: "Deleted.",
  gone: "That picture is already gone.",
  deleteDenied: "Only the person who made this picture, the member it shows, or a helper can delete it.",
  deleteFailed: "I could not delete the picture. Try again in a moment.",
};

const copy = (text: string): SafeText => escapeText(text);

export type AvatarDeps = {
  web: Pick<SlackWeb, "member" | "uploadFile" | "deleteFile" | "ephemeral">;
  site: Pick<SiteClient, "recordAudit">;
  log: Logger;
  fetch: typeof fetch;
  // Helpers and admins (ctx.isHelper counts both).
  isHelper(slackId: string): Promise<boolean>;
};

export type AvatarCommand = { text: string; user_id: string; channel_id: string; team_id?: string };
export type AvatarArgs = { command: AvatarCommand; reply: SlashReply; ctx: Pick<Ctx, "config" | "now"> };

// A step either gives its value or the private message to show the requester.
type Step<T> = { ok: true; value: T } | { ok: false; message: SafeText };
const refuse = <T = never>(text: string): Step<T> => ({ ok: false, message: copy(text) });

// A workspace member who is a person: not a bot, not deactivated, not a guest or a Slack Connect stranger, and on the requester's team.
// Without a team id from either side nobody matches (fail closed).
export function isMakeable(member: MemberProfile, teamId: string): boolean {
  if (teamId === "" || member.teamId !== teamId) return false;
  return !member.bot && !member.deleted && !member.guest;
}

// Off when no channel is listed; refused in an unlisted or a silenced channel (config already keeps the two apart; this is the check
// at the moment of posting); otherwise allowed (null).
export function channelRefusal(config: Pick<Config, "avatarChannelIds"> & SilenceSettings, channel: string): SafeText | null {
  if (config.avatarChannelIds.length === 0) return copy(MESSAGES.off);
  if (isSilencedChannel(channel, config)) return copy(MESSAGES.notHere);
  return config.avatarChannelIds.includes(channel) ? null : copy(MESSAGES.notHere);
}

async function findMember(web: AvatarDeps["web"], slackId: string, teamId: string): Promise<Step<MemberProfile>> {
  const found = await web.member(slackId);
  if (!found.ok) return refuse(found.code === "user_not_found" ? MESSAGES.noMember : MESSAGES.lookupFailed);
  if (!isMakeable(found.value, teamId)) return refuse(MESSAGES.notMember);
  if (!found.value.avatarUrl) return refuse(MESSAGES.noPicture);
  return { ok: true, value: found.value };
}

async function fetchPicture(deps: AvatarDeps, url: string): Promise<Step<Uint8Array>> {
  const got = await downloadAvatar(url, { fetch: deps.fetch, timeoutMs: DOWNLOAD_TIMEOUT_MS, maxBytes: PICTURE_MAX_BYTES, maxRedirects: DOWNLOAD_MAX_REDIRECTS });
  if (got.ok) return { ok: true, value: got.bytes };
  // A host refusal is permanent (the picture is not on a Slack host), so it is not worded as a retry.
  if (got.reason === "host") return refuse(MESSAGES.notSlackPicture);
  return refuse(got.reason === "too_large" ? MESSAGES.tooLarge : MESSAGES.downloadFailed);
}

// Checks the format and the size from the header alone, so a huge picture is never decoded.
function checkHeader(bytes: Uint8Array): Step<"png" | "jpeg"> {
  const format = pictureFormat(bytes);
  const size = pictureSize(bytes);
  if (!format || !size) return refuse(MESSAGES.format);
  if (!withinPictureLimits(size)) return refuse(MESSAGES.dimensions);
  if (format === "png" && !boundedPng(bytes)) return refuse(MESSAGES.unreadable);
  return { ok: true, value: format };
}

function makePng(bytes: Uint8Array, format: "png" | "jpeg", size: number): Step<Uint8Array> {
  try {
    return { ok: true, value: encodePng(pixelate(decodePicture(bytes, format), size)) };
  } catch {
    return refuse(MESSAGES.unreadable);
  }
}

function uploadMessage(code: string): string {
  if (code === "missing_scope") return MESSAGES.missingScope;
  if (code === "not_in_channel" || code === "channel_not_found") return MESSAGES.notInChannel;
  return MESSAGES.postFailed;
}

async function postPicture(deps: AvatarDeps, channel: string, png: Uint8Array): Promise<Step<string>> {
  const posted = await deps.web.uploadFile({ channel, file: png, filename: FILE_NAME, comment: copy(PICTURE_COMMENT) });
  if (posted.ok) return { ok: true, value: posted.value.fileId };
  deps.log.warn("pixelavatar.upload_failed", { code: posted.code });
  return refuse(uploadMessage(posted.code));
}

// The private note with the delete control. The button carries the file id; the press is checked again in onDelete.
function noteBlocks(fileId: string): SlackBlock[] {
  return [
    { type: "section", text: { type: "mrkdwn", text: copy(MESSAGES.noteText) } },
    {
      type: "actions",
      elements: [{ type: "button", action_id: DELETE_ACTION, value: fileId, style: "danger", text: { type: "plain_text", text: MESSAGES.deleteButton } }],
    },
  ];
}

// The whole flow from a request to a posted picture. Each step can stop it with a private message.
async function makeAndPost(deps: AvatarDeps, command: AvatarCommand, request: PixelRequest): Promise<Step<string>> {
  const member = await findMember(deps.web, request.target ?? command.user_id, command.team_id ?? "");
  if (!member.ok) return member;
  const bytes = await fetchPicture(deps, member.value.avatarUrl);
  if (!bytes.ok) return bytes;
  const header = checkHeader(bytes.value);
  if (!header.ok) return header;
  const png = makePng(bytes.value, header.value, request.size);
  if (!png.ok) return png;
  return postPicture(deps, command.channel_id, png.value);
}

type Requests = { deps: AvatarDeps; requesters: RequesterMemory };

// Posts the picture, remembers who made it, then sends the requester the note with the delete control.
async function runRequest(state: Requests, command: AvatarCommand, reply: SlashReply, request: PixelRequest): Promise<void> {
  const posted = await makeAndPost(state.deps, command, request);
  if (!posted.ok) {
    await reply({ text: posted.message });
    return;
  }
  state.requesters.remember(posted.value, command.user_id, request.target);
  const noted = await state.deps.web.ephemeral({ channel: command.channel_id, user: command.user_id, text: copy(MESSAGES.noteText), blocks: noteBlocks(posted.value) });
  if (!noted.ok) await reply({ text: copy(MESSAGES.noButton) });
}

export function createAvatarCommand(deps: AvatarDeps) {
  const state: Requests = { deps, requesters: createRequesterMemory(MEMORY_LIMIT) };
  const cooldown = createWindowLimiter({ limit: 1, windowMs: COOLDOWN_MS });
  let inFlight = 0;

  async function handle({ command, reply, ctx }: AvatarArgs): Promise<void> {
    const refusal = channelRefusal(ctx.config, command.channel_id);
    if (refusal) {
      await reply({ text: refusal });
      return;
    }
    const parsed = parseAvatarRequest(command.text);
    if (!parsed.ok) {
      await reply({ text: copy(parsed.reason === "size" ? MESSAGES.sizeRange : MESSAGES.usage) });
      return;
    }
    // Only a request that will be acted on uses up the person's minute and the in-flight slot.
    if (!cooldown.take(command.user_id, ctx.now().getTime())) {
      await reply({ text: copy(MESSAGES.cooldown) });
      return;
    }
    if (inFlight >= MAX_IN_FLIGHT) {
      await reply({ text: copy(MESSAGES.busy) });
      return;
    }
    inFlight += 1;
    try {
      await runRequest(state, command, reply, parsed.value);
    } finally {
      inFlight -= 1;
    }
  }

  // The delete control. The value is only a file id: the press is allowed for the person who made the picture, the member it shows,
  // or a helper, and a picture with no remembered maker (after a restart) can only be deleted by a helper.
  async function onDelete(body: unknown, action: unknown): Promise<void> {
    const press = readPress(body, action);
    if (!press) return;
    try {
      await deletePicture(deps, state.requesters, press);
    } catch (err) {
      deps.log.warn("pixelavatar.delete_failed", { code: reasonOf(err) });
    }
  }

  return { handle, onDelete };
}

type Press = { clicker: string; channel: string; fileId: string };
type PressBody = { user?: { id?: string }; channel?: { id?: string }; container?: { channel_id?: string } };

// A press carries its channel in channel, or in the container of the message it was on.
function pressChannel(body: PressBody): string {
  return body.channel?.id || body.container?.channel_id || "";
}

function readPress(body: unknown, action: unknown): Press | null {
  const b = (body ?? {}) as PressBody;
  const fileId = (action as { value?: unknown } | undefined)?.value;
  if (!b.user?.id || typeof fileId !== "string") return null;
  return { clicker: b.user.id, channel: pressChannel(b), fileId };
}

async function deletePicture(deps: AvatarDeps, requesters: RequesterMemory, press: Press): Promise<void> {
  const { clicker, fileId } = press;
  const own = requesters.requesterOf(fileId) === clicker || requesters.subjectOf(fileId) === clicker;
  if (!own && !(await deps.isHelper(clicker))) {
    await noteTo(deps, press, MESSAGES.deleteDenied);
    return;
  }
  const removed = await deps.web.deleteFile(fileId);
  if (!removed.ok && removed.code === "file_not_found") {
    requesters.forget(fileId);
    await noteTo(deps, press, MESSAGES.gone);
    return;
  }
  if (removed.ok) requesters.forget(fileId);
  if (!own) await auditHelperDelete(deps, clicker, removed);
  await noteTo(deps, press, removed.ok ? MESSAGES.deleted : MESSAGES.deleteFailed);
}

// A helper removing someone else's picture is a staff action, so it is audited. A refusal is never retried.
async function auditHelperDelete(deps: AvatarDeps, clicker: string, removed: { ok: true } | { ok: false; code: string }): Promise<void> {
  await recordStaffAction(deps.site, deps.log, {
    actorSlackId: clicker,
    actorKind: "staff",
    action: "bot_message_deleted",
    result: removed.ok ? "ok" : "error",
    reason: removed.ok ? undefined : removed.code,
  });
}

// A private note to the person who pressed the button. Without a channel in the press there is nowhere to send it, so it is logged.
async function noteTo(deps: AvatarDeps, press: Press, text: string): Promise<void> {
  if (!press.channel) {
    deps.log.warn("pixelavatar.no_channel_for_note", {});
    return;
  }
  await deps.web.ephemeral({ channel: press.channel, user: press.clicker, text: copy(text) });
}
