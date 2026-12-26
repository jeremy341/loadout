// The contracts every bot module builds against (apps/bot/README.md). Pure types and one tiny helper: no Slack or network
// code lives here, so modules can be written and tested in parallel against fakes.
import type { App } from "@slack/bolt";
import type { ModelGate } from "./contracts/model";
import type { SafeText } from "./slack/egress";

export type Config = {
  botName: string;
  slackBotToken: string;
  // The app-level token (xapp-) for Socket Mode: the bot connects out to Slack and needs no public address.
  slackAppToken: string;
  // The bot's own Postgres connection (its tables in the shared database). Empty only with the in-memory site.
  databaseUrl: string;
  // The site: the published Docs, and the platform views (person, ships, outbox, fulfiller alerts) behind the service key.
  siteBaseUrl: string;
  serviceKey: string;
  // BOT_FAKE_SITE=1: the in-memory site, for local testing. loadConfig refuses it unless SITE_BASE_URL is this machine.
  fakeSite: boolean;
  // Optional ids. An empty string means the feature is off. Never hard code an id anywhere.
  helpChannelId: string;
  adminSlackIds: readonly string[];
  orphanBotId: string;
  orphanReply: string;
  anthropicApiKey: string;
  aiDailyTokenBudget: number;
  aiUserRequestsPerHour: number;
  port: number;
  logLevel: "debug" | "info" | "warn" | "error";
  // Staff features, all off by default. An empty reaction name turns the delete-by-reaction off; WELCOME_ENABLED needs its channel;
  // an empty log channel turns the ship log off.
  deleteReactionEmoji: string;
  welcomeEnabled: boolean;
  welcomeChannelId: string;
  // The staff member pinged in the thread of each public welcome. Empty means no ping.
  welcomePingSlackId: string;
  logChannelId: string;
  // Channel recap (W2.5): channels where a message that starts with the bot's name and "recap" gets a private summary. Empty is off.
  recapChannelIds: readonly string[];
  // True when no recap channel is listed and the model key is set: recaps then work in any channel the bot is in (not the help,
  // silenced or review channels).
  recapEverywhere: boolean;
  // Style training (W2.4): the one channel the bot collects messages from for its tone notes. Empty is off.
  styleTrainingChannelId: string;
  communityFactsEnabled: boolean;
  memoryViewEnabled: boolean;
  docsAnswersEnabled: boolean;
  calculatorsEnabled: boolean;
  trackAdvisorEnabled: boolean;
  // Daily channel summary (W2.6): the channels that get a stored summary each day, and the "today so far" and "yesterday" words.
  // Empty is off. It needs the model key and is never the help channel.
  summaryChannelIds: readonly string[];
  // True when no summary channel is listed and the model key is set: "compact" and "yesterday" then work in any channel the bot is in.
  summaryEverywhere: boolean;
  // Pixel-art avatar command: the channels where /loadout-pixelavatar works. Empty means the command is off. Never the help channel.
  avatarChannelIds: readonly string[];
  // Conversation: replies when named, @-mentioned or written to directly, and joins a conversation uninvited now and then.
  chatEnabled: boolean;
  // How often the bot acts on an opening it judged good, in percent, and how long it waits in one channel after joining in.
  joinInPercent: number;
  joinInCooldownMinutes: number;
  // Whether the bot learns facts about the people it talks with (they can turn it off with "memory off").
  memoryLearningEnabled: boolean;
  // The web search key for direct-message replies. Empty means no web search.
  braveSearchKey: string;
  // Silenced channels (W3.3): the bot starts no reply there (no recap, summary, thanks or picture).
  // DMs, private replies and outbox posts still work. Empty is off. Never the help, training or avatar channel.
  silencedChannelIds: readonly string[];
  // The review channel (W3.3): name-triggered tools stay quiet there. Empty is off.
  reviewChannelId: string;
  // The main channel that "channel-invite:main" outbox items invite people to (W3.7). Empty is off.
  inviteMainChannelId: string;
};

export type TicketStatus = "open" | "closed";

export type TicketRow = {
  id: string;
  channelId: string;
  messageTs: string;
  authorSlackId: string;
  title: string | null;
  text: string;
  status: TicketStatus;
  claimedBy: string | null;
  closedBy: string | null;
  keepOpen: boolean;
  lastMessageAt: string;
  createdAt: string;
};

export type PersonView = {
  linked: boolean;
  handle?: string;
  // One entry per track: Tools, Systems, Compute, Hardware.
  levels?: { track: string; level: number; approvedHours: number }[];
  approvedHours?: number;
  ore?: number;
};

export type OutboxItem = { id: string; kind: string; slackId: string; text: string; href: string | null };

export type JobKind = "reminder" | "countdown" | "poll";
export type JobRow = { id: string; kind: JobKind; ownerSlackId: string; runAt: string; payload: Record<string, unknown> };

export type QaRow = { question: string; answer: string; links: string[]; hits: number; confirmedAt: string };

export type ShipView = { projectId: string; title: string; url: string; approvedAt: string };

// The help desk's totals, read live from the site. resolved counts closed tickets.
export type TicketStats = { total: number; open: number; resolved: number; asOf: string };

// One line in the audit record of a staff action. It never holds message text.
// The fact actions are sent only for refused and failed attempts. The training actions are sent for a start or stop and for a refused one;
// summaries_deleted is sent only for a refused or failed delete of a channel summary (a successful one is audited in the same
// transaction as the delete). A failed write is only logged; it never blocks the action.
export type AuditAction = "helper_added" | "helper_removed" | "bot_message_deleted" | "fact_added" | "fact_removed" | "training_started" | "training_stopped" | "memory_lookup" | "memory_purged" | "summaries_deleted";
export type AuditEntry = {
  actorSlackId: string;
  actorKind: "staff" | "system";
  action: AuditAction;
  targetSlackId?: string;
  result: "ok" | "denied" | "error";
  reason?: string;
};

// Community facts (wave 2, W2.1): plain text about the community, never about a person. Admins add and remove; helpers list.
export type ServerFact = { id: string; text: string; createdAt: string };

// Per-person memory (wave 2, W2.2, learning restored by the Pixorpheus parity change). Facts stay until deletion or 180 days after their
// last update.
export type MemoryFact = { id: string; text: string; sourceTs: string; createdAt: string; updatedAt: string };
export type MemoryView = { optedIn: boolean; facts: MemoryFact[] };

// The channel tone notes (wave 2, W2.4): one row. Both fields are null until the first save.
export type StyleNotes = { notes: string | null; updatedAt: string | null };

// One channel's summary for one day (wave 2, W2.6): bullets only.
export type DailySummary = { bullets: string[]; createdAt: string };

// The bot's data. Its own tables are read and written over its own Postgres connection (db/store.ts); the platform's views (person,
// ships, outbox, fulfiller alerts) come from the site's /api/internal/bot routes. Every method resolves, or throws SiteError with a
// short code. Admin-gated methods (addHelper, removeHelper, addServerFact, removeServerFact, clearStyle, deleteSummaries) take the
// admin's Slack id and check it against ADMIN_SLACK_IDS. A refusal is SiteError("forbidden", 403), and an empty list is
// SiteError("admin_list_not_configured", 503).
// A closed ticket close to a new question: where its Slack thread is, so the desk can link it.
export type SimilarTicket = { id: string; title: string | null; url: string; channelId: string; messageTs: string };

export interface SiteClient {
  createTicket(input: { channelId: string; messageTs: string; authorSlackId: string; text: string }): Promise<{ ticket: TicketRow; linked: boolean }>;
  getTicket(id: string): Promise<TicketRow | null>;
  findTicketByMessage(channelId: string, messageTs: string): Promise<TicketRow | null>;
  updateTicket(id: string, patch: { title?: string; status?: TicketStatus; claimedBy?: string | null; closedBy?: string | null; keepOpen?: boolean; actorSlackId?: string | null }): Promise<TicketRow>;
  addTicketMessage(id: string, input: { slackTs?: string; authorKind: "person" | "helper" | "bot"; authorSlackId?: string; text: string }): Promise<void>;
  listOpenTickets(): Promise<TicketRow[]>;
  similarTicket(text: string): Promise<SimilarTicket | null>;

  listHelpers(): Promise<string[]>;
  addHelper(adminSlackId: string, slackId: string): Promise<void>;
  removeHelper(adminSlackId: string, slackId: string): Promise<void>;

  person(slackId: string): Promise<PersonView>;
  lastShip(slackId: string): Promise<ShipView | null>;
  approvedShips(slackId: string): Promise<ShipView[]>;

  outbox(): Promise<OutboxItem[]>;
  // slackTs: the time of the posted message. The site records it on a ticket reply.
  ackOutbox(id: string, slackTs?: string): Promise<void>;
  failOutbox(id: string, code: string, final: boolean): Promise<void>;

  qaGet(question: string): Promise<QaRow | null>;
  qaPut(row: { question: string; answer: string; links: string[] }): Promise<void>;

  listJobs(): Promise<JobRow[]>;
  createJob(input: { kind: JobKind; ownerSlackId: string; runAt: string; payload: Record<string, unknown> }): Promise<JobRow>;
  finishJob(id: string): Promise<void>;
  countJobs(ownerSlackId: string, kind: JobKind): Promise<number>;

  ticketStats(): Promise<TicketStats>;
  recordAudit(entry: AuditEntry): Promise<void>;

  // Community facts (W2.1). The fact text is stored verbatim, so the bot checks its content rules before it gets here.
  listServerFacts(): Promise<ServerFact[]>;
  addServerFact(adminSlackId: string, text: string): Promise<{ id: string }>;
  removeServerFact(adminSlackId: string, id: string): Promise<void>;

  // Per-person memory (W2.2). A reason is required when the viewer is not the person; that read is audited. optedIn says whether the
  // bot is learning about the person: true unless they turned it off.
  memory(slackId: string, viewerSlackId: string, reason?: string): Promise<MemoryView>;
  // Off deletes every stored fact in the same transaction; on lets the bot learn again.
  setMemoryConsent(slackId: string, optedIn: boolean): Promise<void>;
  // Without an id, every fact of the person is removed.
  forgetMemory(slackId: string, id?: string): Promise<{ removed: number }>;
  // Stores what the bot learned from one message, scrubbed and capped. Nothing is stored for a person who turned memory off.
  rememberFacts(slackId: string, facts: readonly { text: string; sourceTs: string }[]): Promise<{ stored: number }>;
  // Replaces the person's communication-style notes (kept as facts that start "Communication style:") with these, at most three.
  // Nothing is stored for a person who turned memory off.
  rememberTraits(slackId: string, traits: readonly string[], sourceTs: string): Promise<{ stored: number }>;

  // Channel tone notes and their opt-outs (W2.4).
  style(): Promise<StyleNotes>;
  setStyle(notes: string): Promise<void>;
  clearStyle(adminSlackId: string): Promise<void>;
  styleOptOuts(): Promise<string[]>;
  setStyleOptOut(slackId: string, optedOut: boolean): Promise<void>;

  // Fulfiller order alerts (W3.6). fulfiller is false for a person without the fulfiller role, and on is their alert setting.
  fulfillerAlert(slackId: string): Promise<{ fulfiller: boolean; on: boolean }>;
  // Sets the alert setting. A person without the fulfiller role is refused: SiteError("not_fulfiller", 403).
  setFulfillerAlert(slackId: string, on: boolean): Promise<{ on: boolean }>;

  // Daily channel summaries (W2.6). A day with no summary resolves to null.
  summary(channelId: string, day: string): Promise<DailySummary | null>;
  putSummary(channelId: string, day: string, bullets: string[]): Promise<void>;
  // Without a day, every summary of the channel is removed.
  deleteSummaries(adminSlackId: string, channelId: string, day?: string): Promise<{ removed: number }>;
}

export class SiteError extends Error {
  constructor(public readonly code: string, public readonly status = 0) {
    super(code);
    this.name = "SiteError";
  }
}

export type Logger = {
  debug(event: string, fields?: Record<string, unknown>): void;
  info(event: string, fields?: Record<string, unknown>): void;
  warn(event: string, fields?: Record<string, unknown>): void;
  error(event: string, fields?: Record<string, unknown>): void;
};

// Shared counters for /loadout-stats, reset at restart.
export type Stats = { ticketsOpened: number; answeredFromDocs: number; autoClosed: number; remindersSent: number; commandsRun: number };

export type Ctx = {
  config: Config;
  site: SiteClient;
  log: Logger;
  stats: Stats;
  // The bot's own Slack user id (compare with event.user) and bot id (compare with event.bot_id), from auth.test at startup.
  // Use isOwnMessage in contracts/identity.ts instead of comparing by hand. botId is "" when Slack did not return one.
  botUserId: string;
  botId: string;
  // The single gate for every model call (desk, ask, docs, recap, style, memory, summary). Always present: a disabled gate refuses.
  ai: ModelGate;
  now(): Date;
  // True for helpers and admins. Cached for 60 seconds.
  isHelper(slackId: string): Promise<boolean>;
  isAdmin(slackId: string): boolean;
  // Docs answer for a question, or null. Provided by the docs module so desk and commands share it.
  // asker says whose request this is, so the model gate can rate limit it.
  // Without it the answerer can only use the docs lane, which only the daily budget limits.
  answer(question: string, asker?: AnswerAsker): Promise<AnswerResult>;
  // Posts as the bot. Rate limited and retried by the slack module.
  say(args: { channel: string; text: SafeText; threadTs?: string }): Promise<{ ts: string } | null>;
  dm(slackId: string, text: SafeText): Promise<{ ok: true } | { ok: false; code: string; final: boolean }>;
};

// notice: true marks a reply that is not a grounded answer ("That detail is not published yet."): fine for a person who asked,
// but never posted unprompted. unavailable: true means the model call was refused or failed: not answered.
export type AnswerResult =
  | { text: string; links: string[]; unavailable?: false; notice?: true }
  | { unavailable: true }
  | null;

// Who is asking and where, so the model gate can apply per-user and per-channel limits.
export type AnswerAsker = {
  lane: "desk" | "ask";
  userId: string;
  channelId: string;
};

export type TimeoutScheduler = {
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
};

export type BotModule = { name: string; register(app: App, ctx: Ctx): void | Promise<void> };
