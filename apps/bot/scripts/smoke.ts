// Smoke test for the desk wiring. Boots the desk against the in-memory site and a fake Slack client
// (no network), drives it with synthetic Slack events and button presses, and asserts the outcome of each flow:
// new question, title modal, thread note, helper macro, auto-close, helper handoff and the site-down retry, then the model gate
// (lead check, per-user limit, no ids in the request).
// Run from apps/bot: bun run scripts/smoke.ts   (exit code 0 on success)
import type { App } from "@slack/bolt";
import { createAccess } from "../src/access";
import { createAnthropicCaller } from "../src/ai/anthropic";
import { createModelGate } from "../src/ai/gate";
import { loadConfig } from "../src/config";
import { createLogger } from "../src/log";
import { createSlackWeb, type SlackClient } from "../src/slack/app";
import { createFakeSite } from "../src/site/fake";
import { wireDesk } from "../src/modules/desk";
import type { Ctx, Stats } from "../src/types";

const HELP = "C0000000001";
const ASKER = "U0000000PER";
const HELPER = "U0000000HLP";
const ADMIN = "U0000000ADM";
const BOT = "U0000000BOT";
const SITE = "https://site.example.test";

const config = loadConfig({
  SLACK_BOT_TOKEN: "xoxb-smoke-not-real",
  SLACK_SIGNING_SECRET: "0123456789abcdef0123456789abcdef",
  SITE_BASE_URL: SITE,
  SERVICE_KEY_SLACK_BOT: "s".repeat(40),
  HELP_CHANNEL_ID: HELP,
  ADMIN_SLACK_IDS: ADMIN,
  SAFEGUARD_LEAD_SLACK_IDS: "U0000000LED",
  AI_USER_REQUESTS_PER_HOUR: "2",
});

let clock = Date.parse("2026-11-18T10:00:00.000Z");
const now = () => new Date(clock);
const log = createLogger("warn", (line) => {
  if (process.env.SMOKE_VERBOSE) console.log(line);
});

// Fake Slack: records every call and hands back timestamps. Only the methods the desk uses are present.
type Call = { op: string; args: Record<string, unknown> };
const calls: Call[] = [];
let tsCounter = 0;
const nextTs = () => `1700000100.${String(++tsCounter).padStart(6, "0")}`;
const record = (op: string, args: Record<string, unknown>) => calls.push({ op, args });
const fakeClient = {
  chat: {
    postMessage: async (args: Record<string, unknown>) => {
      // The returned ts is also kept on the call so the script can match later edits to it.
      const ts = nextTs();
      record("chat.postMessage", { ...args, returnedTs: ts });
      return { ok: true, ts, channel: args.channel };
    },
    update: async (args: Record<string, unknown>) => {
      record("chat.update", args);
      return { ok: true, ts: args.ts };
    },
    delete: async (args: Record<string, unknown>) => {
      record("chat.delete", args);
      return { ok: true };
    },
    postEphemeral: async (args: Record<string, unknown>) => {
      record("chat.postEphemeral", args);
      return { ok: true };
    },
  },
  reactions: {
    add: async (args: Record<string, unknown>) => {
      record("reactions.add", args);
      return { ok: true };
    },
    remove: async (args: Record<string, unknown>) => {
      record("reactions.remove", args);
      return { ok: true };
    },
  },
  conversations: {
    open: async (args: Record<string, unknown>) => {
      record("conversations.open", args);
      return { ok: true, channel: { id: "D0000000001" } };
    },
  },
  views: {
    open: async (args: Record<string, unknown>) => {
      record("views.open", args);
      return { ok: true };
    },
  },
  auth: { test: async () => ({ ok: true, user_id: BOT }) },
} as unknown as SlackClient;

// Fake Bolt app: stores the handlers the modules register so the script can call them directly.
type Handler = (args: Record<string, unknown>) => Promise<void>;
const events = new Map<string, Handler>();
const actions = new Map<string, Handler>();
const views = new Map<string, Handler>();
const fakeApp = {
  client: fakeClient,
  event: (type: string, fn: Handler) => events.set(type, fn),
  action: (id: string, fn: Handler) => actions.set(id, fn),
  view: (id: string, fn: Handler) => views.set(id, fn),
  use: () => undefined,
  error: () => undefined,
} as unknown as App;

const site = createFakeSite({ helpers: [HELPER], admins: [ADMIN], clock: now });
const web = createSlackWeb(fakeClient, { log, now: () => Date.now(), sleep: async () => undefined });
const access = createAccess({ site, adminSlackIds: config.adminSlackIds });
const stats: Stats = { ticketsOpened: 0, autoClosed: 0, remindersSent: 0, commandsRun: 0 };

// The model gate over a fake provider: it records the request bodies so the checks below can look for ids.
const providerBodies: string[] = [];
const providerFetch = (async (_url: string, init: { body: string }) => {
  providerBodies.push(init.body);
  return new Response(JSON.stringify({ content: [{ type: "text", text: "ok" }], usage: { input_tokens: 4, output_tokens: 1 } }), { status: 200 });
}) as unknown as typeof fetch;
const ai = createModelGate({
  caller: createAnthropicCaller({ apiKey: "smoke-not-real", fetch: providerFetch }),
  config,
  now: () => clock,
  log,
});

const ctx: Ctx = {
  config,
  site,
  log,
  stats,
  botUserId: BOT,
  botId: "B0000000BOT",
  ai,
  now,
  isHelper: access.isHelper,
  isAdmin: access.isAdmin,
  say: web.say,
  dm: web.dm,
};

const { flow } = wireDesk(fakeApp, ctx, {
  emoji: config.emoji,
  web,
  now,
  // Advancing the clock is the only "wait" the smoke needs. The first wait also brings the site back.
  sleep: async (ms) => {
    clock += ms;
    site.setDown(false);
  },
});

// Dispatch helpers that mirror how Bolt calls the handlers.
async function message(event: Record<string, unknown>): Promise<void> {
  const fn = events.get("message");
  if (!fn) throw new Error("no message handler");
  await fn({ event });
}
async function button(id: string, value: string, user: string, extra: Record<string, unknown> = {}): Promise<void> {
  const fn = actions.get(id);
  if (!fn) throw new Error(`no action ${id}`);
  await fn({
    ack: async () => undefined,
    action: { value },
    body: { user: { id: user }, channel: { id: HELP }, trigger_id: "T0000000001", ...extra },
  });
}

const failures: string[] = [];
function check(label: string, ok: boolean, detail = ""): void {
  console.log(`${ok ? "PASS" : "FAIL"} ${label}${ok || !detail ? "" : ` (${detail})`}`);
  if (!ok) failures.push(label);
}
const opsSince = (from: number, op: string) => calls.slice(from).filter((c) => c.op === op);

const QUESTION_TS = nextTs();
const RESET = calls.length;

// The helper handoff, the title prompt and the counters that follow a new question.
function checkFirstReply(placeholder: Call | undefined): void {
  const update = opsSince(RESET, "chat.update").find((c) => String(c.args.text).includes("A helper will answer"));
  check("the helper handoff edits the placeholder in place", update !== undefined && update.args.ts === placeholder?.args.returnedTs);
  check("the reply has a resolve button", JSON.stringify(update?.args.blocks).includes("desk_resolve"));
  const prompt = opsSince(RESET, "chat.postEphemeral").find((c) => c.args.user === ASKER);
  check("the author is offered a title prompt (ephemeral)", prompt !== undefined);
  check("stats count the ticket", stats.ticketsOpened === 1);
}

// 1. A new question: reaction, placeholder, ticket, helper handoff edited in place, title prompt.
async function stepNewQuestion(): Promise<string> {
  await message({
    channel: HELP,
    ts: QUESTION_TS,
    user: ASKER,
    text: "How is ore earned from approved hours?",
  });
  const reaction = opsSince(RESET, "reactions.add").find((c) => c.args.timestamp === QUESTION_TS);
  check("new question gets the open reaction", reaction?.args.name === config.emoji.open);
  const placeholder = opsSince(RESET, "chat.postMessage").find((c) => c.args.thread_ts === QUESTION_TS);
  check("a placeholder is posted in the thread", placeholder?.args.text === "Opening a ticket.");
  const tickets = [...site.state.tickets.values()];
  check("a ticket is created for the question", tickets.length === 1 && tickets[0]?.messageTs === QUESTION_TS);
  checkFirstReply(placeholder);
  return tickets[0]?.id ?? "";
}

// 2. Title modal: the button opens a modal, the submission stores the title.
async function stepTitle(ticketId: string): Promise<void> {
  await button("desk_title_open", ticketId, ASKER);
  check("Set title opens the modal", opsSince(RESET, "views.open").length === 1);
  const submit = views.get("desk_title_submit");
  if (!submit) throw new Error("no title submit handler");
  await submit({
    ack: async () => undefined,
    view: {
      private_metadata: ticketId,
      state: { values: { title: { value: { value: "Ore question" } } } },
    },
  });
  check("the submitted title is saved on the ticket", site.state.tickets.get(ticketId)?.title === "Ore question");
}

// 3. A person replies in the thread: it is recorded as a person message.
async function stepThreadReply(): Promise<void> {
  await message({ channel: HELP, ts: nextTs(), thread_ts: QUESTION_TS, user: ASKER, text: "thanks, that helped a lot" });
  check("a person thread reply is stored on the ticket", site.state.messages.some((m) => m.authorKind === "person"));
}

// 5. Helper macro: ?resolve closes the ticket, the reaction flips and the macro message is deleted.
async function stepMacros(ticketId: string): Promise<void> {
  const macroTs = nextTs();
  const beforeMacro = calls.length;
  await message({ channel: HELP, ts: macroTs, thread_ts: QUESTION_TS, user: HELPER, text: "?resolve" });
  check("?resolve by a helper closes the ticket", site.state.tickets.get(ticketId)?.status === "closed");
  check("?resolve records the helper as closer", site.state.tickets.get(ticketId)?.closedBy === HELPER);
  check("the macro message is deleted after running", opsSince(beforeMacro, "chat.delete").some((c) => c.args.ts === macroTs));
  check(
    "the reaction flips to resolved",
    opsSince(beforeMacro, "reactions.add").some((c) => c.args.name === config.emoji.resolved),
  );

  // A non-helper cannot run a macro: the text is recorded as a normal message instead.
  const beforeFake = calls.length;
  await message({ channel: HELP, ts: nextTs(), thread_ts: QUESTION_TS, user: ASKER, text: "?reopen" });
  check("a macro from a non helper does nothing", opsSince(beforeFake, "chat.delete").length === 0 && site.state.tickets.get(ticketId)?.status === "closed");

  // 6. Reopen through the helper macro.
  await message({ channel: HELP, ts: nextTs(), thread_ts: QUESTION_TS, user: HELPER, text: "?reopen please" });
  check("?reopen by a helper reopens the ticket", site.state.tickets.get(ticketId)?.status === "open");
}

// 7. A second question opens another ticket for the auto-close check.
async function stepFallback(): Promise<string> {
  const before = calls.length;
  const offTopicTs = nextTs();
  await message({ channel: HELP, ts: offTopicTs, user: ASKER, text: "Will there be a bus to the moon next summer?" });
  const offTopicUpdate = opsSince(before, "chat.update").find((c) => String(c.args.text).includes("A helper will answer"));
  check("the second ticket replies 'a helper will answer'", offTopicUpdate !== undefined);
  check("a second ticket is opened for it", site.state.tickets.size === 2);
  return offTopicTs;
}

// 8. Auto-close: after 6 quiet days both open tickets (the reopened question and the off-topic one) qualify.
async function stepAutoClose(offTopicTs: string): Promise<void> {
  clock += 6 * 24 * 60 * 60 * 1000;
  const beforeClose = calls.length;
  const closed = await flow.runAutoClose();
  check("auto-close closes both quiet open tickets", closed === 2, `closed ${closed}`);
  const closedTicket = [...site.state.tickets.values()].find((t) => t.messageTs === offTopicTs);
  check("the auto-closed ticket is closed in the site", closedTicket?.status === "closed");
  check("auto-close posts one note in the thread", opsSince(beforeClose, "chat.postMessage").filter((c) => c.args.thread_ts === offTopicTs).length === 1);
  check("stats count the auto closes", stats.autoClosed === 2);
}

// 9. Site down: the ticket is retried and the placeholder changes; the first retry brings the site back.
async function stepSiteDown(): Promise<void> {
  site.setDown(true);
  const downTs = nextTs();
  await message({ channel: HELP, ts: downTs, user: ASKER, text: "Can someone check my sensor wiring please" });
  const downUpdate = calls.filter((c) => c.op === "chat.update" && String(c.args.text).includes("could not reach"));
  check("site down changes the placeholder text", downUpdate.length >= 1);
  check("the ticket is created once the site is back", [...site.state.tickets.values()].some((t) => t.messageTs === downTs));
}

// 10. The model gate: a request carries words only, the per-user limit holds, and no lead means no call.
async function stepModelGate(): Promise<void> {
  const ask = (userId: string, prompt: string) => ai.call({ lane: "recap", userId, channelId: HELP, system: "Answer briefly.", prompt, maxTokens: 20 });
  check("the gate lets a first question through", (await ask(ASKER, `Person: <@${ASKER}> what is Ore?`)).ok);
  check("the request body holds no Slack mention or id", !/<@|U0000000PER/.test(providerBodies.join("")));
  await ask(ASKER, "second");
  const third = await ask(ASKER, "third");
  check("the third request in an hour is refused for that person", !third.ok && third.reason === "user_limit");
  const noLead = createModelGate({ caller: createAnthropicCaller({ apiKey: "smoke-not-real", fetch: providerFetch }), config: { ...config, safeguardLeadSlackIds: [] }, now: () => clock, log });
  const refused = await noLead.call({ lane: "recap", userId: HELPER, channelId: HELP, system: "s", prompt: "p", maxTokens: 5 });
  check("with no safeguarding lead the gate refuses", !refused.ok && refused.reason === "no_lead");
}

async function main(): Promise<void> {
  const ticketId = await stepNewQuestion();
  await stepTitle(ticketId);
  await stepThreadReply();
  await stepMacros(ticketId);
  await stepAutoClose(await stepFallback());
  await stepSiteDown();
  await stepModelGate();

  console.log(failures.length === 0 ? "\nAll smoke checks passed." : `\n${failures.length} check(s) failed.`);
  if (failures.length > 0) process.exit(1);
}

main().catch((err: unknown) => {
  console.error("smoke crashed:", err);
  process.exit(1);
});
