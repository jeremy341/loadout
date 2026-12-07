// The Slack bot's part of a person's data export, read from the three Slack-keyed tables. Server only. The shape and the mapping are in
// export.ts. A person with no Slack id is not looked up at all: nothing is held for them under any key.
//
// API:
//   botExportFor(slackId | null) -> BotExport   the empty export for null; otherwise the consent, the facts and the opt-out for that id
import { botExportView, emptyBotExport, type BotExport } from "./export";
import { memoryFor } from "./memory-data";
import { hasStyleOptOut } from "./style-data";

export async function botExportFor(slackId: string | null): Promise<BotExport> {
  if (!slackId) return emptyBotExport();
  const [memory, optedOut] = await Promise.all([memoryFor(slackId), hasStyleOptOut(slackId)]);
  return botExportView(memory, optedOut);
}
