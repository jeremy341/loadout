// Egress safety: every string that reaches Slack is escaped for mrkdwn on the way out, so user, site or model text cannot
// ping, link or break a message (a pinged <!channel>, a hidden <https://x|label> link, a swallowed <tag>).
// API: SafeText (a string branded as already escaped), escapeText(text), userText(text, { max, oneLine, defangDomains }),
//      mrkdwn`literal ${safeValue}` (literal parts are trusted markup; values must be SafeText or numbers, so a plain string
//      is a compile error), joinSafe(parts, separator), mention(userId), channelRef(channelId), safeLink(url, label),
//      neutralise(text), defangDomains(text), createSlashReply({ respond, log, name }).
// Why a brand: a string cannot say at run time whether it was escaped, so the type says it. Anything that goes into
// mrkdwn`...` has to come out of escapeText, userText, mention, channelRef, safeLink or another mrkdwn first.
import type { ChannelId, LinkAddress, RawText, UserId } from "../text-names";
import type { Logger } from "../types";

import { escapeText, userText, type SafeText } from "./egress-text";

export { defangDomains, escapeText, joinSafe, mrkdwn, neutralise, userText } from "./egress-text";
export type { Interpolation, SafeText, UserTextOptions } from "./egress-text";

// Only this module constructs Slack references after validating their destinations.
const brand = (text: RawText): SafeText => text as SafeText;

const USER_ID = /^[UW][A-Z0-9]{8,20}$/;
const CHANNEL_ID = /^[CG][A-Z0-9]{8,20}$/;

// A real mention for a valid Slack user id; anything else becomes a plain word, never markup.
export function mention(userId: UserId): SafeText {
  return USER_ID.test(userId) ? brand(`<@${userId}>`) : escapeText("someone");
}

export function channelRef(channelId: ChannelId): SafeText {
  return CHANNEL_ID.test(channelId) ? brand(`<#${channelId}>`) : escapeText("a channel");
}

const MAX_URL_LENGTH = 2000;
const MAX_LABEL = 80;
// Characters that would end or change a Slack link, and anything that is not visible.
const URL_FORBIDDEN = /[<>|!\s\u0000-\u001f\u007f]/;

function hasCredentials(url: URL): boolean {
  return url.username !== "" || url.password !== "";
}

function parseHttps(raw: LinkAddress): URL | null {
  const candidate = raw.trim();
  if (candidate.length === 0 || candidate.length > MAX_URL_LENGTH) return null;
  if (URL_FORBIDDEN.test(candidate)) return null;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" || url.hostname === "") return null;
    return hasCredentials(url) ? null : url;
  } catch {
    return null;
  }
}

function linkLabel(label: RawText, host: LinkAddress): RawText {
  const flat = userText(label, { max: MAX_LABEL, oneLine: true, defangDomains: label.trim().toLowerCase() !== host });
  // A "|" inside a label would be read as the end of the label.
  return flat.replace(/\|/g, "¦");
}

// A link to an https address. With no label Slack shows the address itself, so nothing can be disguised. With a label,
// the label is escaped and bare domains in it are defanged, so it cannot name a different site than the one it opens.
// An address that is not a plain https address gives the label alone (or nothing), never a link.
export function safeLink(url: LinkAddress, label?: RawText): SafeText {
  const parsed = parseHttps(url);
  if (!parsed) return label ? userText(label, { max: MAX_LABEL, oneLine: true, defangDomains: true }) : brand("");
  const href = parsed.href.replace(/&/g, "&amp;");
  if (!label || label.trim() === "") return brand(`<${href}>`);
  return brand(`<${href}|${linkLabel(label, parsed.hostname)}>`);
}

export type SlashMessage = { text: SafeText; response_type?: "ephemeral" | "in_channel" };
export type SlashRespond = (message: SlashMessage) => Promise<unknown>;
// True when Slack accepted the reply.
export type SlashReply = (message: SlashMessage) => Promise<boolean>;

// The reply for a slash command: private unless the message says otherwise, and a failed respond is logged and
// swallowed. It never falls back to posting in the channel, so private output (a person's hours, a helper list) stays
// private when Slack refuses the response URL.
export function createSlashReply(opts: { respond: SlashRespond; log: Logger; name: string }): SlashReply {
  return async (message) => {
    try {
      await opts.respond({ text: message.text, response_type: message.response_type ?? "ephemeral" });
      return true;
    } catch {
      opts.log.warn("command.respond_failed", { name: opts.name });
      return false;
    }
  };
}
