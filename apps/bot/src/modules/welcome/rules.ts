// The public welcome: the wording and the limits. Pure, so the wording and numbers are tested alone.
// API: welcomeText(member, helpChannelId, random) -> SafeText; pingText(staffId) -> SafeText;
//      WELCOME_SETTLE_MS, WELCOME_RETRY_AFTER_FAILURE_MS, WELCOMES_PER_MINUTE.
import { channelRef, escapeText, mention, mrkdwn, type SafeText } from "../../slack/egress";

// The wait before the welcome, so a join that is undone a moment later is not welcomed.
export const WELCOME_SETTLE_MS = 10_000;
// After a post or profile lookup fails, the same person is not tried again for this long.
export const WELCOME_RETRY_AFTER_FAILURE_MS = 7 * 24 * 60 * 60 * 1000;
export const WELCOMES_PER_MINUTE = 20;

// TODO(owner): placeholder wording, not the approved welcome text. The owner's text replaces it and is provisional until approved.
// Each line greets the new member by mention in the channel, says where to ask (the help channel) and that the bot can open a ticket.
const GREETINGS: readonly ((who: SafeText, where: SafeText) => SafeText)[] = [
  (who, where) => mrkdwn`Welcome to LOADOUT, ${who}! Questions go in ${where}, and I can open a ticket for a helper.`,
  (who, where) => mrkdwn`Hey ${who}, glad you're here! If you get stuck, ask in ${where} and a helper will pick it up.`,
  (who, where) => mrkdwn`${who} just joined LOADOUT! Say hi, and ask anything in ${where}.`,
];

export function welcomeText(member: string, helpChannelId: string, random: number): SafeText {
  const where = helpChannelId ? channelRef(helpChannelId) : escapeText("the help channel");
  const pick = GREETINGS[Math.min(GREETINGS.length - 1, Math.max(0, Math.floor(random * GREETINGS.length)))]!;
  return pick(mention(member), where);
}

// The thread reply that lets a staff member know someone new joined.
export function pingText(staffId: string): SafeText {
  return mrkdwn`${mention(staffId)} someone new just joined.`;
}
