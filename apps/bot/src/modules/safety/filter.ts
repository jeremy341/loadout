import type { FilterContext, FilterReason, FilterReply, FilterVerdict } from "../../contracts/safety";
import { normalizeConfusables } from "./confusables";
import { hasUnpublishedNumber } from "./numbers";
import { isAllowedUrl } from "./urls";
import { hasBannedWord } from "./words";

const MONEY = /(?:[$€£]\s?\d|\b\d[\d,.]*\s?(?:[$€£]|\b(?:usd|eur|dollars?|euros?|pounds?|bucks)\b))/i;
const DATE = /\b(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+(?:\d{1,2}(?:,?\s+\d{4})?|20\d{2})\b|\b\d{4}-\d{2}-\d{2}\b|\b(?:spring|summer|autumn|fall|winter)\s+20\d{2}\b/i;
const OUTCOME = /\b(?:your project|your ship|the project|the submission|this|it)\s+(?:(?:is|was|will be|will)\s+)?(?:approved|accepted|passed|pass)\b|\byou\s+(?:will\s+be|are)\s+(?:accepted|approved|passed)\b|\b(?:will|would)\s+(?:be\s+)?(?:accepted|approved|passed)\b|\b(?:reviewers?|hack club|the team)\s+(?:will\s+)?(?:accept|approve|pass)(?:ed)?\s+(?:loadout|it|you|this|your project|your submission)\b|\b(?:hack club|the team)\s+(?:has\s+)?(?:accepted|approved)\s+(?:loadout|it|you)\b|\b(?:i|we)\s+(?:(?:have|had)\s+)?(?:approved|accepted|passed)\s+(?:you|this|it)\b/i;
const MASS_PING = /<!(?:channel|here|everyone)>|@(?:channel|here|everyone)\b/i;
const USER_MENTION = /<@([UW][A-Z0-9]+)>/g;
const CHANNEL_MENTION = /<#([CG][A-Z0-9]+)(?:\|([^>]*))?>/g;

function slackSyntax(text: string, context: FilterContext): string | null {
  if (MASS_PING.test(text)) return null;
  if (hasCustomChannelLabel(text)) return null;
  return text.replace(USER_MENTION, (mention, id: string) => context.allowedUserIds.includes(id) ? mention : "[user]")
    .replace(CHANNEL_MENTION, (mention, id: string) => context.allowedChannelIds.includes(id) ? mention : "[channel]");
}

function hasCustomChannelLabel(text: string): boolean {
  if (!/<#[CG][A-Z0-9]+\|([^>]+)>/.test(text)) return false;
  return [...text.matchAll(CHANNEL_MENTION)].some((m) => Boolean(m[2]) && m[2] !== m[1]);
}

function hasForeignBrand(text: string): boolean {
  return /\b(?:pixorpheus|pixl|pixo)\b/i.test(text);
}

// A promise of money, a date or an outcome, in that order.
function claimReason(text: string): FilterReason | null {
  if (MONEY.test(text)) return "money";
  if (DATE.test(text)) return "date";
  return OUTCOME.test(text) ? "outcome_claim" : null;
}

function blockedReason(text: string, context: FilterContext): FilterReason | null {
  if (!text.trim()) return "empty";
  if (hasBannedWord(text) || hasForeignBrand(text)) return "banned_word";
  if (!isAllowedUrl(text, context)) return "url";
  const claim = claimReason(text);
  if (claim) return claim;
  if (hasUnpublishedNumber(text, context.published, context.retrievedText)) return "unpublished_number";
  if (slackSyntax(text, context) === null) return "slack_syntax";
  return null;
}

export const filterReply: FilterReply = (text, context) => {
  const normalized = normalizeConfusables(text);
  const reason = blockedReason(normalized, context);
  if (reason) return { ok: false, reason };
  return { ok: true, text: slackSyntax(text, context) ?? "" };
};
