// The help desk flow (spec sections 3 and 12): a new question, thread replies, macros, resolve and reopen,
// the title prompt and auto-close. Pure rules are in rules.ts; Slack calls go through SlackWeb and site calls
// through SiteClient, both injected so the flow can be driven by fakes. A new question is in intake.ts, the title
// prompt in titles.ts, and resolve, reopen and auto-close in lifecycle.ts.
// API: createDeskFlow(deps) -> DeskFlow. Action ids: desk_resolve, desk_reopen, desk_title_open, desk_title_skip,
// modal callback desk_title_submit (the module in index.ts wires them).
import type { Ctx, Logger, SiteClient, Stats } from "../../types";
import type { SlackWeb } from "../../slack/app";
import { createQuestionIntake, TICKET_TEXT_MAX } from "./intake";
import { createTicketLifecycle } from "./lifecycle";
import { parseMacro } from "./rules";
import { createTitlePrompts } from "./titles";

export { TITLE_CALLBACK } from "./titles";

export type DeskDeps = {
  helpChannel: string;
  siteBaseUrl: string;
  // The bot's own Slack id: the actor recorded when the bot itself closes a ticket (auto-close).
  botUserId: string;
  emoji: { open: string; resolved: string };
  site: SiteClient;
  web: SlackWeb;
  log: Logger;
  stats: Stats;
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
  isHelper: Ctx["isHelper"];
  answer: Ctx["answer"];
};

export type Incoming = { channel: string; ts: string; user: string; text: string };
export type ThreadIncoming = Incoming & { thread_ts: string };

export type DeskFlow = ReturnType<typeof createDeskFlow>;

export function createDeskFlow(d: DeskDeps) {
  const titles = createTitlePrompts(d);
  const lifecycle = createTicketLifecycle(d);

  // A thread reply. Helpers may run a macro (then it is deleted); anything else is kept as a ticket message.
  async function handleThreadMessage(m: ThreadIncoming): Promise<void> {
    if (m.channel !== d.helpChannel) return;
    const ticket = await d.site.findTicketByMessage(m.channel, m.thread_ts);
    if (!ticket) return;
    const helper = await d.isHelper(m.user);
    const macro = parseMacro(m.text, helper);
    if (macro) {
      await lifecycle.runMacro(ticket, macro, m.user);
      const removed = await d.web.remove(m.channel, m.ts);
      if (!removed.ok) d.log.info("macro_not_deleted", { code: removed.code });
      return;
    }
    await d.site.addTicketMessage(ticket.id, {
      slackTs: m.ts,
      authorKind: helper ? "helper" : "person",
      authorSlackId: m.user,
      text: m.text.slice(0, TICKET_TEXT_MAX),
    });
  }

  return {
    handleQuestion: createQuestionIntake(d, titles.prompt),
    handleThreadMessage,
    resolveByButton: lifecycle.resolveByButton,
    reopenByButton: lifecycle.reopenByButton,
    openTitle: titles.open,
    saveTitle: titles.save,
    skipTitle: titles.skip,
    runAutoClose: lifecycle.runAutoClose,
  };
}
