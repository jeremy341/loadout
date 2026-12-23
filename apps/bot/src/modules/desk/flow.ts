// The help desk flow: a new question, thread replies, macros, resolve and reopen,
// the title prompt and auto-close. Pure rules are in rules.ts; Slack calls go through SlackWeb and site calls
// through SiteClient, both injected so the flow can be driven by fakes. A new question is in intake.ts, the title
// prompt in titles.ts, and resolve, reopen and auto-close in lifecycle.ts.
// API: createDeskFlow(deps) -> DeskFlow. Action ids: desk_resolve, desk_reopen, desk_title_open, desk_title_skip,
// modal callback desk_title_submit (the module in index.ts wires them).
import type { Ctx, Logger, SiteClient, Stats } from "../../types";
import type { SlackWeb } from "../../slack/app";
import { createQuestionIntake, TICKET_TEXT_MAX } from "./intake";
import { createTicketLifecycle } from "./lifecycle";
import { COPY } from "./copy";
import { isUnknownMacro, parseMacro } from "./rules";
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
// hasFile: the reply carries a file, so it is kept even when it has no words.
export type ThreadIncoming = Incoming & { thread_ts: string; hasFile?: boolean };

// The site needs text on every ticket message, so a reply that is only a file is kept with this in place of words.
const FILE_ONLY_TEXT = "(file)";

export type DeskFlow = ReturnType<typeof createDeskFlow>;

export function createDeskFlow(d: DeskDeps) {
  const titles = createTitlePrompts(d);
  const lifecycle = createTicketLifecycle(d);

  // A thread reply. Helpers may run a macro (then it is deleted); anything else is kept as a ticket message.
  async function handleThreadMessage(m: ThreadIncoming): Promise<void> {
    if (m.channel !== d.helpChannel) return;
    const words = m.text.trim() === "" ? (m.hasFile ? FILE_ONLY_TEXT : "") : m.text;
    // Nothing to keep: no words and no file.
    if (words === "") return;
    const ticket = await d.site.findTicketByMessage(m.channel, m.thread_ts);
    if (!ticket) return;
    const helper = await d.isHelper(m.user);
    const macro = parseMacro(words, helper);
    if (macro) {
      await lifecycle.runMacro(ticket, macro, m.user);
      const removed = await d.web.remove(m.channel, m.ts);
      if (!removed.ok) d.log.info("macro_not_deleted", { code: removed.code });
      return;
    }
    // Not kept on the ticket: it is a command that did not work, not a reply.
    if (helper && isUnknownMacro(words)) {
      await d.web.ephemeral({ channel: m.channel, user: m.user, text: COPY.unknownMacro, threadTs: m.thread_ts });
      return;
    }
    await d.site.addTicketMessage(ticket.id, {
      slackTs: m.ts,
      authorKind: helper ? "helper" : "person",
      authorSlackId: m.user,
      text: words.slice(0, TICKET_TEXT_MAX),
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
