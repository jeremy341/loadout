// Welcome direct message (spec W1.4): the wording and the limits. Pure, so the wording and numbers are tested alone.
// API: welcomeText(helpChannelId) -> SafeText; WELCOME_SETTLE_MS, WELCOME_RETRY_AFTER_FAILURE_MS, WELCOMES_PER_MINUTE.
import { channelRef, escapeText, mrkdwn, type SafeText } from "../../slack/egress";

// The wait before the DM, so a join that is undone a moment later is not welcomed.
export const WELCOME_SETTLE_MS = 10_000;
// After a DM or profile lookup fails, the same person is not tried again for this long.
export const WELCOME_RETRY_AFTER_FAILURE_MS = 7 * 24 * 60 * 60 * 1000;
export const WELCOMES_PER_MINUTE = 20;

// TODO(owner): placeholder wording, not the approved welcome text. The owner's text replaces it and is provisional until approved.
// It must still say: thanks for joining; where to ask (the help channel); and that the bot can open a ticket.
export function welcomeText(helpChannelId: string): SafeText {
  const where = helpChannelId ? channelRef(helpChannelId) : escapeText("the help channel");
  return mrkdwn`Thanks for joining LOADOUT! Ask questions in ${where}. I can open a ticket for a helper.`;
}
