// The contracts every bot module builds against (plans/proposals/slack-bot-spec.md). Pure types and one tiny helper: no Slack or network
// code lives here, so modules can be written and tested in parallel against fakes.
import type { App } from "@slack/bolt";
import type { ModelGate } from "./contracts/model";
import type { SafeText } from "./slack/egress";

export type Config = {
  botName: string;
  triggerWords: readonly string[];
  slackBotToken: string;
  slackSigningSecret: string;
  siteBaseUrl: string;
  serviceKey: string;
  // Optional ids. An empty string means the feature is off. Never hard code an id anywhere.
  helpChannelId: string;
  adminSlackIds: readonly string[];
  orphanBotId: string;
  orphanReply: string;
  anthropicApiKey: string;
  // Slack user ids of the safeguarding lead(s). Empty means no model call happens at all (fail closed, see contracts/model.ts).
  // Channels where ordinary messages are screened, in addition to DMs and addressed messages.
  safeguardChannelIds: readonly string[];
  safeguardLeadSlackIds: readonly string[];
  aiDailyTokenBudget: number;
  aiUserRequestsPerHour: number;
  port: number;
  logLevel: "debug" | "info" | "warn" | "error";
  // Staff features, all off by default. An empty reaction name turns the delete-by-reaction off; WELCOME_ENABLED needs its channel;
  // an empty log channel turns the ship log off.
  deleteReactionEmoji: string;
  welcomeEnabled: boolean;
  welcomeChannelId: string;
  logChannelId: string;
  // Channel recap (W2.5): channels where a message that starts with the bot's name and "recap" gets a private summary. Empty is off.
  recapChannelIds: readonly string[];
  // Style training (W2.4): the one channel the bot collects messages from for its tone notes. Empty is off.
  styleTrainingChannelId: string;
  communityFactsEnabled: boolean;
  memoryViewEnabled: boolean;
  docsAnswersEnabled: boolean;
  calculatorsEnabled: boolean;
  trackAdvisorEnabled: boolean;
  // Daily channel summary (W2.6): the channels that get a stored summary each day, and the "today so far" and "yesterday" words.
  // Empty is off. It needs the model key and a safeguarding lead, as recap does, and is never the help channel.
  summaryChannelIds: readonly string[];
  // Pixel-art avatar command: the channels where /loadout-pixelavatar works. Empty means the command is off. Never the help channel.
  avatarChannelIds: readonly string[];
  // Silenced channels (W3.3): the bot starts no reply there (no recap, summary, thanks or picture).
  // Outbox posts, the safeguarding screen, DMs and private replies still work. Empty is off. Never the help, training or avatar channel.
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
// summaries_deleted is sent only for a refused or failed delete of a channel summary (the platform audits a successful one). The
// platform must deploy its audit route before the bot, or the write is refused (the bot only logs that, it never blocks).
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

// Per-person memory (wave 2, W2.2). The platform retains historical facts until deletion or expiry.
export type MemoryFact = { id: string; text: string; sourceTs: string; createdAt: string; updatedAt: string };
export type MemoryView = { optedIn: boolean; facts: MemoryFact[] };

// The channel tone notes (wave 2, W2.4): one row. Both fields are null until the first save.
export type StyleNotes = { notes: string | null; updatedAt: string | null };

// One channel's summary for one day (wave 2, W2.6): bullets only.
export type DailySummary = { bullets: string[]; createdAt: string };

// The site routes under /api/internal/bot (spec section 9). Every method resolves, or throws SiteError with a short code.
// Admin-gated methods (addServerFact, removeServerFact, clearStyle, deleteSummaries) take the admin's Slack id; the platform checks it
// against its own admin list, which can differ from the bot's ADMIN_SLACK_IDS. A refusal is SiteError("forbidden", 403), and an empty
// platform list is SiteError("admin_list_not_configured", 503).
export interface SiteClient {
  createTicket(input: { channelId: string; messageTs: string; authorSlackId: string; text: string }): Promise<{ ticket: TicketRow; linked: boolean }>;
  getTicket(id: string): Promise<TicketRow | null>;
  findTicketByMessage(channelId: string, messageTs: string): Promise<TicketRow | null>;
  updateTicket(id: string, patch: { title?: string; status?: TicketStatus; claimedBy?: string | null; closedBy?: string | null; keepOpen?: boolean; actorSlackId?: string | null }): Promise<TicketRow>;
  addTicketMessage(id: string, input: { slackTs?: string; authorKind: "person" | "helper" | "bot"; authorSlackId?: string; text: string }): Promise<void>;
  listOpenTickets(): Promise<TicketRow[]>;
  similarTicket(text: string): Promise<{ id: string; title: string | null; url: string } | null>;

  listHelpers(): Promise<string[]>;
  addHelper(adminSlackId: string, slackId: string): Promise<void>;
  removeHelper(adminSlackId: string, slackId: string): Promise<void>;

  person(slackId: string): Promise<PersonView>;
  lastShip(slackId: string): Promise<ShipView | null>;
  approvedShips(slackId: string): Promise<ShipView[]>;

  outbox(): Promise<OutboxItem[]>;
  ackOutbox(id: string): Promise<void>;
  failOutbox(id: string, code: string, final: boolean): Promise<void>;

  qaGet(question: string): Promise<QaRow | null>;
  qaPut(row: { question: string; answer: string; links: string[] }): Promise<void>;

  listJobs(): Promise<JobRow[]>;
  createJob(input: { kind: JobKind; ownerSlackId: string; runAt: string; payload: Record<string, unknown> }): Promise<JobRow>;
  finishJob(id: string): Promise<void>;
  countJobs(ownerSlackId: string, kind: JobKind): Promise<number>;

  ticketStats(): Promise<TicketStats>;
  recordAudit(entry: AuditEntry): Promise<void>;

  // Community facts (W2.1). The fact text is stored verbatim, so the bot screens it before it gets here.
  listServerFacts(): Promise<ServerFact[]>;
  addServerFact(adminSlackId: string, text: string): Promise<{ id: string }>;
  removeServerFact(adminSlackId: string, id: string): Promise<void>;

  // Per-person memory (W2.2). A reason is required when the viewer is not the person; the platform audits that read.
  memory(slackId: string, viewerSlackId: string, reason?: string): Promise<MemoryView>;
  setMemoryConsent(slackId: string, optedIn: false): Promise<void>;
  // Without an id, every fact of the person is removed.
  forgetMemory(slackId: string, id?: string): Promise<{ removed: number }>;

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
  // asker says whose request this is, so the model gate can rate limit it and the safeguarding screen can run first.
  // Without it the answerer can only use the docs lane, which only the daily budget limits.
  // { safeguarded: true } means the screen hit: the person has already been answered privately and the leads told, so the
  // caller must say nothing more (in particular not "not in the docs").
  answer(question: string, asker?: AnswerAsker): Promise<AnswerResult>;
  // Posts as the bot. Rate limited and retried by the slack module.
  say(args: { channel: string; text: SafeText; threadTs?: string }): Promise<{ ts: string } | null>;
  dm(slackId: string, text: SafeText): Promise<{ ok: true } | { ok: false; code: string; final: boolean }>;
};

// notice: true marks a reply that is not a grounded answer ("That detail is not published yet."): fine for a person who asked,
// but never posted unprompted. unavailable: true means the model call was refused or failed: not answered.
export type AnswerResult =
  | { text: string; links: string[]; safeguarded?: false; unavailable?: false; notice?: true }
  | { safeguarded: true }
  | { unavailable: true; safeguarded?: false }
  | null;

// Who is asking and where. The optional fields only matter when the screen hits: they say how to answer the person privately
// (a slash command passes its ephemeral reply) and which message the leads' permalink points to.
export type AnswerAsker = {
  lane: "desk" | "ask";
  userId: string;
  channelId: string;
  messageTs?: string;
  dm?: boolean;
  reply?: (text: SafeText) => Promise<unknown>;
};

export type TimeoutScheduler = {
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
};

export type BotModule = { name: string; register(app: App, ctx: Ctx): void | Promise<void> };
