// Test-only fakes for the bot modules: a Ctx, a SiteClient, a Slack App and a Logger that record what happened.
// Imports contract types and the fake site's ticket row only, so tests do not depend on the slack or config code.
import type { App } from "@slack/bolt";
import { createFakeModelGate } from "../contracts/fakes";
import type { ModelGate } from "../contracts/model";
import { newTicketRow } from "../site/fake";
import { SiteError, type AuditEntry, type Config, type Ctx, type JobRow, type Logger, type OutboxItem, type PersonView, type QaRow, type ServerFact, type ShipView, type SiteClient, type Stats, type TicketStats } from "../types";

export const BOT_USER_ID = "U0000000001";
export const BOT_ID = "B0000000001";
export const ADMIN_ID = "U0000000002";
export const HELPER_ID = "U0000000003";
export const MEMBER_ID = "U0000000004";
export const HELP_CHANNEL = "C0000000001";
export const CHANNEL = "C0000000003";

export function fakeConfig(overrides: Partial<Config> = {}): Config {
  return {
    botName: "Hannes",
    slackBotToken: "xoxb-test",
    slackAppToken: "xapp-test",
    databaseUrl: "",
    siteBaseUrl: "https://site.test",
    serviceKey: "k".repeat(32),
    fakeSite: false,
    helpChannelId: HELP_CHANNEL,
    adminSlackIds: [ADMIN_ID],
    orphanBotId: "",
    orphanReply: "thx orphan",
    anthropicApiKey: "",
    aiDailyTokenBudget: 200_000,
    aiUserRequestsPerHour: 20,
    deleteReactionEmoji: "",
    welcomeEnabled: false,
    welcomeChannelId: "",
    welcomePingSlackId: "",
    logChannelId: "",
    recapChannelIds: [],
    recapEverywhere: false,
    styleTrainingChannelId: "",
    communityFactsEnabled: false,
    memoryViewEnabled: false,
    docsAnswersEnabled: false,
    calculatorsEnabled: false,
    trackAdvisorEnabled: false,
    summaryChannelIds: [],
    summaryEverywhere: false,
    avatarChannelIds: [],
    chatEnabled: false,
    joinInPercent: 45,
    joinInCooldownMinutes: 10,
    memoryLearningEnabled: false,
    braveSearchKey: "",
    silencedChannelIds: [],
    reviewChannelId: "",
    inviteMainChannelId: "",
    port: 3000,
    logLevel: "error",
    ...overrides,
  };
}

export type FakeLog = Logger & { events: { level: string; event: string; fields?: Record<string, unknown> }[] };

export function fakeLog(): FakeLog {
  const events: FakeLog["events"] = [];
  const rec = (level: string) => (event: string, fields?: Record<string, unknown>) => {
    events.push({ level, event, fields });
  };
  return { events, debug: rec("debug"), info: rec("info"), warn: rec("warn"), error: rec("error") };
}

// An in-memory site. Each method records its calls so tests can assert on them.
export type FakeSite = SiteClient & {
  calls: { method: string; args: unknown[] }[];
  jobs: JobRow[];
  outboxItems: OutboxItem[];
  acked: string[];
  failed: { id: string; code: string; final: boolean }[];
  helpers: string[];
  personView: PersonView;
  ships: ShipView[];
  last: ShipView | null;
  listHelpersError: Error | null;
  // What ticketStats answers; an Error makes it throw. audits holds the entries recordAudit accepted; auditError makes it throw.
  ticketStatsResult: TicketStats | Error;
  audits: AuditEntry[];
  auditError: Error | null;
  // Community facts: serverFacts is what the list answers and what an add appends to; serverFactsError makes an add or a remove throw;
  // serverFactsListError makes the list throw.
  serverFacts: ServerFact[];
  serverFactsError: Error | null;
  serverFactsListError: Error | null;
  // Fulfiller order alerts: who holds the role, whose alerts are on, and errors that make a read or a write throw.
  fulfillers: string[];
  orderAlertsOn: string[];
  fulfillerReadError: Error | null;
  fulfillerWriteError: Error | null;
};

type Recorder = (method: string, args: unknown[]) => void;

type FulfillerFakes = Pick<SiteClient, "fulfillerAlert" | "setFulfillerAlert">;

// A write needs the fulfiller role, as the platform's route does; it answers the setting it stored. The read and write errors make a call throw.
function fulfillerFakes(rec: Recorder, site: () => FakeSite): FulfillerFakes {
  return {
    async fulfillerAlert(slackId) {
      rec("fulfillerAlert", [slackId]);
      const s = site();
      if (s.fulfillerReadError) throw s.fulfillerReadError;
      return { fulfiller: s.fulfillers.includes(slackId), on: s.orderAlertsOn.includes(slackId) };
    },
    async setFulfillerAlert(slackId, on) {
      rec("setFulfillerAlert", [slackId, on]);
      const s = site();
      if (s.fulfillerWriteError) throw s.fulfillerWriteError;
      if (!s.fulfillers.includes(slackId)) throw new SiteError("not_fulfiller", 403);
      const others = s.orderAlertsOn.filter((id) => id !== slackId);
      s.orderAlertsOn = on ? [...others, slackId] : others;
      return { on };
    },
  };
}

type TicketFakes = Pick<SiteClient, "createTicket" | "getTicket" | "findTicketByMessage" | "updateTicket" | "addTicketMessage" | "listOpenTickets" | "similarTicket">;

function ticketFakes(rec: Recorder): TicketFakes {
  return {
    async createTicket(input) {
      rec("createTicket", [input]);
      return { ticket: newTicketRow(input, "t1", input.messageTs), linked: false };
    },
    async getTicket() {
      rec("getTicket", []);
      return null;
    },
    async findTicketByMessage() {
      rec("findTicketByMessage", []);
      return null;
    },
    async updateTicket() {
      throw new Error("updateTicket not faked");
    },
    async addTicketMessage(id, input) {
      rec("addTicketMessage", [id, input]);
    },
    async listOpenTickets() {
      return [];
    },
    async similarTicket() {
      return null;
    },
  };
}

type PeopleFakes = Pick<SiteClient, "listHelpers" | "addHelper" | "removeHelper" | "person" | "lastShip" | "approvedShips">;

// `site` holds the data fields, so a test that changes one changes what these answer.
function peopleFakes(rec: Recorder, site: () => FakeSite): PeopleFakes {
  return {
    async listHelpers() {
      rec("listHelpers", []);
      const { listHelpersError, helpers } = site();
      if (listHelpersError) throw listHelpersError;
      return helpers;
    },
    async addHelper(admin, slackId) {
      rec("addHelper", [admin, slackId]);
    },
    async removeHelper(admin, slackId) {
      rec("removeHelper", [admin, slackId]);
    },
    async person(slackId) {
      rec("person", [slackId]);
      return site().personView;
    },
    async lastShip(slackId) {
      rec("lastShip", [slackId]);
      return site().last;
    },
    async approvedShips(slackId) {
      rec("approvedShips", [slackId]);
      return site().ships;
    },
  };
}

function outboxFakes(rec: Recorder, site: () => FakeSite): Pick<SiteClient, "outbox" | "ackOutbox" | "failOutbox"> {
  return {
    async outbox() {
      rec("outbox", []);
      const items = site().outboxItems;
      site().outboxItems = [];
      return items;
    },
    async ackOutbox(id) {
      site().acked.push(id);
    },
    async failOutbox(id, code, final) {
      site().failed.push({ id, code, final });
    },
  };
}

function docsFakes(rec: Recorder): Pick<SiteClient, "qaGet" | "qaPut"> {
  return {
    async qaGet(question): Promise<QaRow | null> {
      rec("qaGet", [question]);
      return null;
    },
    async qaPut(row) {
      rec("qaPut", [row]);
    },
  };
}

function jobFakes(rec: Recorder, site: () => FakeSite): Pick<SiteClient, "listJobs" | "createJob" | "finishJob" | "countJobs"> {
  return {
    async listJobs() {
      return site().jobs.slice();
    },
    async createJob(input) {
      rec("createJob", [input]);
      const job: JobRow = { id: `j${site().jobs.length + 1}`, kind: input.kind, ownerSlackId: input.ownerSlackId, runAt: input.runAt, payload: input.payload };
      site().jobs.push(job);
      return job;
    },
    async finishJob(id) {
      rec("finishJob", [id]);
      site().jobs = site().jobs.filter((j) => j.id !== id);
    },
    async countJobs(ownerSlackId, kind) {
      return site().jobs.filter((j) => j.ownerSlackId === ownerSlackId && j.kind === kind).length;
    },
  };
}

const DEFAULT_STATS: TicketStats = { total: 12, open: 4, resolved: 8, asOf: "2026-12-07T10:00:00.000Z" };

type StatsFakes = Pick<SiteClient, "ticketStats" | "recordAudit">;

function statsFakes(rec: Recorder, site: () => FakeSite): StatsFakes {
  return {
    async ticketStats() {
      rec("ticketStats", []);
      const result = site().ticketStatsResult;
      if (result instanceof Error) throw result;
      return result;
    },
    async recordAudit(entry) {
      rec("recordAudit", [entry]);
      const failure = site().auditError;
      if (failure) throw failure;
      site().audits.push(entry);
    },
  };
}

type ServerFactFakes = Pick<SiteClient, "listServerFacts" | "addServerFact" | "removeServerFact">;

// Community facts. The list answers serverFacts, and serverFactsListError makes it throw. serverFactsError makes an add or a remove
// throw (a SiteError such as forbidden, facts_full or timeout). A successful add appends the fact, so a test sees what was stored.
function serverFactFakes(rec: Recorder, site: () => FakeSite): ServerFactFakes {
  return {
    async listServerFacts() {
      rec("listServerFacts", []);
      const { serverFactsListError, serverFacts } = site();
      if (serverFactsListError) throw serverFactsListError;
      return serverFacts.map((f) => ({ ...f }));
    },
    async addServerFact(adminSlackId, text) {
      rec("addServerFact", [adminSlackId, text]);
      const failure = site().serverFactsError;
      if (failure) throw failure;
      const id = `f${site().serverFacts.length + 1}`;
      site().serverFacts.push({ id, text, createdAt: "2026-12-07T10:00:00.000Z" });
      return { id };
    },
    async removeServerFact(adminSlackId, id) {
      rec("removeServerFact", [adminSlackId, id]);
      const failure = site().serverFactsError;
      if (failure) throw failure;
      if (!site().serverFacts.some((f) => f.id === id)) throw new SiteError("not_found", 404);
      site().serverFacts = site().serverFacts.filter((f) => f.id !== id);
    },
  };
}

type OtherRouteFakes = Pick<
  SiteClient,
  "memory" | "setMemoryConsent" | "forgetMemory" | "rememberFacts" | "rememberTraits" | "style" | "setStyle" | "clearStyle" | "styleOptOuts" | "setStyleOptOut" | "summary" | "putSummary" | "deleteSummaries"
>;

// Memory, tone notes and summaries: each method records its call and answers an empty state. Tests replace one to give it data.
function unusedRouteFakes(rec: Recorder): OtherRouteFakes {
  return {
    async memory(slackId) {
      rec("memory", [slackId]);
      return { optedIn: true, facts: [] };
    },
    async setMemoryConsent(slackId, optedIn) {
      rec("setMemoryConsent", [slackId, optedIn]);
    },
    async rememberFacts(slackId, facts) {
      rec("rememberFacts", [slackId, facts]);
      return { stored: facts.length };
    },
    async rememberTraits(slackId, traits, sourceTs) {
      rec("rememberTraits", [slackId, traits, sourceTs]);
      return { stored: traits.length };
    },
    async forgetMemory(slackId, id) {
      rec("forgetMemory", [slackId, id]);
      return { removed: 0 };
    },
    async style() {
      rec("style", []);
      return { notes: null, updatedAt: null };
    },
    async setStyle(notes) {
      rec("setStyle", [notes]);
    },
    async clearStyle(adminSlackId) {
      rec("clearStyle", [adminSlackId]);
    },
    async styleOptOuts() {
      rec("styleOptOuts", []);
      return [];
    },
    async setStyleOptOut(slackId, optedOut) {
      rec("setStyleOptOut", [slackId, optedOut]);
    },
    async summary(channelId, day) {
      rec("summary", [channelId, day]);
      return null;
    },
    async putSummary(channelId, day, bullets) {
      rec("putSummary", [channelId, day, bullets]);
    },
    async deleteSummaries(adminSlackId, channelId, day) {
      rec("deleteSummaries", [adminSlackId, channelId, day]);
      return { removed: 0 };
    },
  };
}

export function fakeSite(overrides: Partial<FakeSite> = {}): FakeSite {
  const calls: FakeSite["calls"] = [];
  const rec: Recorder = (method, args) => void calls.push({ method, args });
  const self = (): FakeSite => site;
  const site: FakeSite = {
    calls,
    jobs: [],
    outboxItems: [],
    acked: [],
    failed: [],
    helpers: [],
    personView: { linked: false },
    ships: [],
    last: null,
    listHelpersError: null,
    ticketStatsResult: DEFAULT_STATS,
    audits: [],
    auditError: null,
    serverFacts: [],
    serverFactsError: null,
    serverFactsListError: null,
    fulfillers: [],
    orderAlertsOn: [],
    fulfillerReadError: null,
    fulfillerWriteError: null,
    ...ticketFakes(rec),
    ...peopleFakes(rec, self),
    ...outboxFakes(rec, self),
    ...docsFakes(rec),
    ...jobFakes(rec, self),
    ...statsFakes(rec, self),
    ...serverFactFakes(rec, self),
    ...unusedRouteFakes(rec),
    ...fulfillerFakes(rec, self),
    ...overrides,
  };
  return site;
}

export type SayCall = { channel: string; text: string; threadTs?: string };
export type DmCall = { slackId: string; text: string };

export type FakeCtx = Ctx & { says: SayCall[]; dms: DmCall[]; clock: { now: Date }; log: FakeLog; site: FakeSite };

export function fakeCtx(opts: { config?: Partial<Config>; site?: Partial<FakeSite>; now?: Date; helpers?: string[]; dmResult?: { ok: true } | { ok: false; code: string; final: boolean }; say?: boolean; ai?: ModelGate } = {}): FakeCtx {
  const config = fakeConfig(opts.config);
  const site = fakeSite(opts.site);
  const clock = { now: opts.now ?? new Date("2026-11-18T12:00:00.000Z") };
  const says: SayCall[] = [];
  const dms: DmCall[] = [];
  const log = fakeLog();
  const helpers = new Set([...(opts.helpers ?? []), ...config.adminSlackIds, HELPER_ID]);
  const stats: Stats = { ticketsOpened: 0, answeredFromDocs: 0, autoClosed: 0, remindersSent: 0, commandsRun: 0 };
  const ctx: FakeCtx = {
    config,
    site,
    log,
    stats,
    botUserId: BOT_USER_ID,
    botId: BOT_ID,
    // An enabled gate that answers "fake reply". Pass ai: createForbiddenModelGate() to prove a path never reaches the model.
    ai: opts.ai ?? createFakeModelGate(),
    now: () => new Date(clock.now.getTime()),
    async isHelper(slackId) {
      return helpers.has(slackId);
    },
    isAdmin(slackId) {
      return config.adminSlackIds.includes(slackId);
    },
    async answer() {
      return null;
    },
    async say(args) {
      if (opts.say === false) return null;
      says.push(args);
      return { ts: `1700000000.${String(says.length).padStart(6, "0")}` };
    },
    async dm(slackId, text) {
      dms.push({ slackId, text });
      return opts.dmResult ?? { ok: true };
    },
    says,
    dms,
    clock,
  };
  return ctx;
}

// A Slack App stub. Records command, event and message handlers so tests can invoke them directly.
export type FakeApp = {
  commands: Map<string, (args: Record<string, unknown>) => Promise<void>>;
  events: Map<string, (args: Record<string, unknown>) => Promise<void>>;
  // Button presses and other block actions, by action id.
  actions: Map<string, (args: Record<string, unknown>) => Promise<void>>;
  messages: ((args: Record<string, unknown>) => Promise<void>)[];
  reactionsAdded: { channel: string; timestamp: string; name: string }[];
  reactionsStore: Record<string, { name: string; count: number; users: string[] }[]>;
  // Posts the fake Slack client accepted, and the channels it joined. postFails makes chat.postMessage throw.
  posts: { channel: string; text: string }[];
  joins: string[];
  postFails: boolean;
  // Messages the fake client deleted (chat.delete).
  deleted: { channel: string; ts: string }[];
  // conversations.invite calls it received. inviteError makes it refuse with that Slack error code.
  invites: { channel: string; users: string }[];
  inviteError: string | null;
  // reactions.remove calls it received.
  reactionsRemoved: { channel: string; timestamp: string; name: string }[];
  // conversations.history answers with history (newest first) and conversations.replies with thread (oldest first).
  // postEphemeral records private posts and throws when ephemeralFails is set.
  history: { ts: string; user?: string; text?: string; subtype?: string; bot_id?: string }[];
  thread: { ts: string; user?: string; text?: string; subtype?: string; bot_id?: string }[];
  ephemerals: { channel: string; user: string; text: string }[];
  ephemeralFails: boolean;
  client: Record<string, unknown>;
};

// The error @slack/web-api throws for a platform refusal, with the Slack code in data.error.
function slackPlatformError(code: string): Error {
  return Object.assign(new Error(code), { code: "slack_webapi_platform_error", data: { error: code } });
}

// The fake Slack client: the methods the bot calls, recorded on app. reactionAddFails makes reactions.add throw.
function fakeSlackClient(app: FakeApp, opts: { reactionAddFails?: boolean }): Record<string, unknown> {
  return {
    reactions: {
      async add(args: { channel: string; timestamp: string; name: string }) {
        if (opts.reactionAddFails) throw new Error("ratelimited");
        app.reactionsAdded.push(args);
        return { ok: true };
      },
      async get(args: { channel: string; timestamp: string }) {
        return { ok: true, message: { reactions: app.reactionsStore[args.timestamp] ?? [] } };
      },
      async remove(args: { channel: string; timestamp: string; name: string }) {
        app.reactionsRemoved.push(args);
        return { ok: true };
      },
    },
    chat: {
      async postMessage(args: { channel: string; text: string }) {
        if (app.postFails) throw new Error("boom");
        app.posts.push({ channel: args.channel, text: args.text });
        return { ok: true, ts: "1700000000.000001" };
      },
      async delete(args: { channel: string; ts: string }) {
        app.deleted.push({ channel: args.channel, ts: args.ts });
        return { ok: true };
      },
      async postEphemeral(args: { channel: string; user: string; text: string }) {
        if (app.ephemeralFails) throw new Error("not_in_channel");
        app.ephemerals.push({ channel: args.channel, user: args.user, text: args.text });
        return { ok: true };
      },
    },
    users: {
      async info() {
        return { ok: true, user: { is_bot: false, profile: { display_name: "Ada" }, real_name: "Ada Lovelace" } };
      },
    },
    conversations: {
      async join(args: { channel: string }) {
        app.joins.push(args.channel);
        return { ok: true };
      },
      async invite(args: { channel: string; users: string }) {
        app.invites.push(args);
        if (app.inviteError) throw slackPlatformError(app.inviteError);
        return { ok: true };
      },
      async history() {
        return { ok: true, messages: app.history };
      },
      async replies() {
        return { ok: true, messages: app.thread };
      },
    },
  };
}

export function fakeApp(opts: { reactionAddFails?: boolean } = {}): FakeApp & App {
  const app: FakeApp = {
    commands: new Map(),
    events: new Map(),
    actions: new Map(),
    messages: [],
    reactionsAdded: [],
    reactionsStore: {},
    posts: [],
    joins: [],
    postFails: false,
    deleted: [],
    invites: [],
    inviteError: null,
    reactionsRemoved: [],
    history: [],
    thread: [],
    ephemerals: [],
    ephemeralFails: false,
    client: {},
  };
  app.client = fakeSlackClient(app, opts);
  const api = {
    command(name: string, fn: (args: Record<string, unknown>) => Promise<void>) {
      app.commands.set(name, fn);
    },
    event(name: string, fn: (args: Record<string, unknown>) => Promise<void>) {
      app.events.set(name, fn);
    },
    action(name: string, fn: (args: Record<string, unknown>) => Promise<void>) {
      app.actions.set(name, fn);
    },
    message(fn: (args: Record<string, unknown>) => Promise<void>) {
      app.messages.push(fn);
    },
    ...app,
    client: app.client,
  };
  // The spread above copies the flags and arrays, so each one a test may set is a live accessor on the internal app: a test that
  // sets it on the returned app is seen by the fake client.
  for (const key of ["postFails", "history", "thread", "ephemeralFails", "inviteError"] as const) {
    Object.defineProperty(api, key, {
      get: () => app[key],
      set: (value: unknown) => {
        (app as unknown as Record<string, unknown>)[key] = value;
      },
      enumerable: true,
    });
  }
  return api as unknown as FakeApp & App;
}

export function job(partial: Partial<JobRow> & Pick<JobRow, "kind">): JobRow {
  return { id: "j1", ownerSlackId: MEMBER_ID, runAt: "2026-11-18T12:00:00.000Z", payload: {}, ...partial };
}
