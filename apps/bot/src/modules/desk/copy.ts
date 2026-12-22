// The desk's fixed texts and the two block builders. The text is SafeText, so raw user or model text cannot reach a block
// without being escaped first. Typed through SlackBlock so Slack's shapes are checked at compile time.
import type { SlackBlock } from "../../slack/app";
import { escapeText, type SafeText } from "../../slack/egress";

export const COPY = {
  looking: escapeText("Opening a ticket."),
  english: escapeText("Please write in English so a helper can follow. Your question is logged."),
  unreachable: escapeText("I could not reach the help desk, a helper will look at this. I will keep trying for a few minutes."),
  notOpened: escapeText("I could not open a ticket for this. Please ping a helper so they see it."),
  helperWillAnswer: escapeText("A helper will answer this one."),
  resolved: escapeText("Marked as resolved. Reopen if you still need help."),
  autoClose: escapeText("Closed because it was quiet for 5 days. Post again if you still need help."),
  titleAsk: escapeText("Want to give this a short title? It helps helpers find it."),
  titleClosed: escapeText("The title prompt has closed. A helper can add one."),
  resolveDenied: escapeText("Only the person who asked or a helper can do that."),
  faq: escapeText("Our FAQ is here:"),
  readMore: escapeText("Read more:"),
  similar: escapeText("A similar question was solved here:"),
};

export const section = (text: SafeText): SlackBlock => ({ type: "section", text: { type: "mrkdwn", text } });

export const buttons = (items: { id: string; label: string; value: string }[]): SlackBlock => ({
  type: "actions",
  elements: items.map((b) => ({
    type: "button" as const,
    action_id: b.id,
    text: { type: "plain_text" as const, text: b.label },
    value: b.value,
  })),
});
