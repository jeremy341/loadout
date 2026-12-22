// In-memory SiteClient for tests, the smoke script and BOT_FAKE_SITE=1 runs.
// API: createFakeSite({ linkedSlackIds?, helpers?, admins?, clock? }) -> FakeSite (a SiteClient plus controls).
// Controls: setDown(true) makes every call fail like an unreachable site; calls records method names;
// state exposes the maps so tests can seed and inspect data. Nothing here touches the network.
import {
  SiteError,
  type AuditEntry,
  type DailySummary,
  type JobKind,
  type JobRow,
  type MemoryFact,
  type OutboxItem,
  type PersonView,
  type QaRow,
  type ServerFact,
  type ShipView,
  type SimilarTicket,
  type SiteClient,
  type StyleNotes,
  type TicketRow,
  type TicketStatus,
  type TicketStats,
} from "../types";

export type FakeSiteOptions = {
  linkedSlackIds?: string[];
  helpers?: string[];
  admins?: string[];
  // People who hold the fulfiller role (order alerts).
  fulfillers?: string[];
  clock?: () => Date;
};

export type FakeMessage = { ticketId: string; slackTs?: string; authorKind: string; authorSlackId?: string; text: string };

// A stored daily summary, keyed by channel and day in the fake's state.
export type FakeSummary = DailySummary & { channelId: string; day: string };

export type FakeSite = SiteClient & {
  setDown(down: boolean): void;
  calls: string[];
  state: {
    tickets: Map<string, TicketRow>;
    messages: FakeMessage[];
    helpers: Set<string>;
    persons: Map<string, PersonView>;
    ships: Map<string, ShipView[]>;
    outbox: OutboxItem[];
    outboxFailures: { id: string; code: string; final: boolean }[];
    qa: Map<string, QaRow>;
    jobs: Map<string, JobRow>;
    similar: SimilarTicket | null;
    audit: AuditEntry[];
    facts: ServerFact[];
    memory: Map<string, MemoryFact[]>;
    // People who turned memory off. Everyone else is learned about.
    memoryOptOuts: Set<string>;
    style: StyleNotes;
    styleOptOuts: Set<string>;
    summaries: Map<string, FakeSummary>;
    // Fulfiller order alerts (W3.6): who holds the fulfiller role, and whose alerts are on.
    fulfillers: Set<string>;
    orderAlerts: Set<string>;
  };
};

type NewTicket = Parameters<SiteClient["createTicket"]>[0];

// A new open ticket as the site stores it. Shared with the module test kit.
export function newTicketRow(input: NewTicket, id: string, at: string): TicketRow {
  return {
    id,
    channelId: input.channelId,
    messageTs: input.messageTs,
    authorSlackId: input.authorSlackId,
    title: null,
    text: input.text,
    status: "open",
    claimedBy: null,
    closedBy: null,
    keepOpen: false,
    lastMessageAt: at,
    createdAt: at,
  };
}

type Store = {
  state: FakeSite["state"];
  linked: Set<string>;
  admins: Set<string>;
  enter(name: string): void;
  nowIso(): string;
  nextId(prefix: string): string;
};

type TicketReads = Pick<SiteClient, "createTicket" | "getTicket" | "findTicketByMessage" | "listOpenTickets" | "similarTicket">;

function ticketFakes({ state, linked, enter, nowIso, nextId }: Store): TicketReads {
  return {
    async createTicket(input) {
      enter("createTicket");
      const at = nowIso();
      const ticket = newTicketRow(input, nextId("tk"), at);
      state.tickets.set(ticket.id, ticket);
      return { ticket, linked: linked.has(input.authorSlackId) };
    },

    async getTicket(id) {
      enter("getTicket");
      return state.tickets.get(id) ?? null;
    },

    async findTicketByMessage(channelId, messageTs) {
      enter("findTicketByMessage");
      for (const ticket of state.tickets.values()) {
        if (ticket.channelId === channelId && ticket.messageTs === messageTs) return ticket;
      }
      return null;
    },

    async listOpenTickets() {
      enter("listOpenTickets");
      return [...state.tickets.values()].filter((t) => t.status === "open");
    },

    async similarTicket() {
      enter("similarTicket");
      return state.similar;
    },
  };
}

type TicketPatch = Parameters<SiteClient["updateTicket"]>[1];

function patched(current: TicketRow, patch: TicketPatch): TicketRow {
  return {
    ...current,
    title: patch.title ?? current.title,
    status: (patch.status as TicketStatus | undefined) ?? current.status,
    claimedBy: patch.claimedBy === undefined ? current.claimedBy : patch.claimedBy,
    closedBy: patch.closedBy === undefined ? current.closedBy : patch.closedBy,
    keepOpen: patch.keepOpen ?? current.keepOpen,
  };
}

function ticketWriteFakes({ state, enter, nowIso }: Store): Pick<SiteClient, "updateTicket" | "addTicketMessage"> {
  return {
    async updateTicket(id, patch) {
      enter("updateTicket");
      const current = state.tickets.get(id);
      if (!current) throw new SiteError("not_found", 404);
      const next = patched(current, patch);
      state.tickets.set(id, next);
      return next;
    },

    async addTicketMessage(id, input) {
      enter("addTicketMessage");
      if (!state.tickets.has(id)) throw new SiteError("not_found", 404);
      state.messages.push({ ticketId: id, slackTs: input.slackTs, authorKind: input.authorKind, authorSlackId: input.authorSlackId, text: input.text });
      const ticket = state.tickets.get(id);
      if (ticket && input.authorKind !== "bot") ticket.lastMessageAt = nowIso();
    },
  };
}

type PeopleFakes = Pick<SiteClient, "listHelpers" | "addHelper" | "removeHelper" | "person" | "lastShip" | "approvedShips">;

function peopleFakes({ state, linked, admins, enter }: Store): PeopleFakes {
  const requireAdmin = (slackId: string) => {
    if (!admins.has(slackId)) throw new SiteError("forbidden", 403);
  };
  return {
    async listHelpers() {
      enter("listHelpers");
      return [...state.helpers];
    },

    async addHelper(adminSlackId, slackId) {
      enter("addHelper");
      requireAdmin(adminSlackId);
      state.helpers.add(slackId);
    },

    async removeHelper(adminSlackId, slackId) {
      enter("removeHelper");
      requireAdmin(adminSlackId);
      state.helpers.delete(slackId);
    },

    async person(slackId) {
      enter("person");
      return state.persons.get(slackId) ?? { linked: linked.has(slackId) };
    },

    async lastShip(slackId) {
      enter("lastShip");
      return state.ships.get(slackId)?.at(-1) ?? null;
    },

    async approvedShips(slackId) {
      enter("approvedShips");
      return state.ships.get(slackId) ?? [];
    },
  };
}

function outboxFakes({ state, enter }: Store): Pick<SiteClient, "outbox" | "ackOutbox" | "failOutbox"> {
  return {
    async outbox() {
      enter("outbox");
      return [...state.outbox];
    },

    async ackOutbox(id) {
      enter("ackOutbox");
      state.outbox = state.outbox.filter((item) => item.id !== id);
    },

    async failOutbox(id, code, final) {
      enter("failOutbox");
      state.outboxFailures.push({ id, code, final });
      if (final) state.outbox = state.outbox.filter((item) => item.id !== id);
    },
  };
}

function docsFakes({ state, enter, nowIso }: Store): Pick<SiteClient, "qaGet" | "qaPut"> {
  return {
    async qaGet(question) {
      enter("qaGet");
      const row = state.qa.get(question);
      if (!row) return null;
      row.hits += 1;
      return row;
    },

    async qaPut(row) {
      enter("qaPut");
      state.qa.set(row.question, { ...row, hits: (state.qa.get(row.question)?.hits ?? 0), confirmedAt: nowIso() });
    },
  };
}

function jobFakes({ state, enter, nextId }: Store): Pick<SiteClient, "listJobs" | "createJob" | "finishJob" | "countJobs"> {
  return {
    async listJobs() {
      enter("listJobs");
      return [...state.jobs.values()];
    },

    async createJob(input) {
      enter("createJob");
      const job: JobRow = { id: nextId("job"), kind: input.kind, ownerSlackId: input.ownerSlackId, runAt: input.runAt, payload: input.payload };
      state.jobs.set(job.id, job);
      return job;
    },

    async finishJob(id) {
      enter("finishJob");
      state.jobs.delete(id);
    },

    async countJobs(ownerSlackId, kind: JobKind) {
      enter("countJobs");
      return [...state.jobs.values()].filter((j) => j.ownerSlackId === ownerSlackId && j.kind === kind).length;
    },
  };
}

// The stats are counted from the tickets, so a test that opens or closes one sees the totals change. Resolved means closed.
function statsAndAuditFakes({ state, enter, nowIso }: Store): Pick<SiteClient, "ticketStats" | "recordAudit"> {
  return {
    async ticketStats(): Promise<TicketStats> {
      enter("ticketStats");
      const all = [...state.tickets.values()];
      return {
        total: all.length,
        open: all.filter((t) => t.status === "open").length,
        resolved: all.filter((t) => t.status === "closed").length,
        asOf: nowIso(),
      };
    },

    async recordAudit(entry) {
      enter("recordAudit");
      state.audit.push(entry);
    },
  };
}

// The platform's gate for its admin-only routes, the same as the real site: an empty list is a setup error, and any other id
// that is not on it is refused. This list is the platform's own, so it can differ from the bot's ADMIN_SLACK_IDS.
function requirePlatformAdmin({ admins }: Store, adminSlackId: string): void {
  if (admins.size === 0) throw new SiteError("admin_list_not_configured", 503);
  if (!admins.has(adminSlackId)) throw new SiteError("forbidden", 403);
}

// The same size limits the real site checks, so a test that breaks one sees the same refusal.
const invalid = () => new SiteError("invalid_request", 400);
const longerThan = (text: string, max: number) => Array.from(text).length > max;

function factFakes(store: Store): Pick<SiteClient, "listServerFacts" | "addServerFact" | "removeServerFact"> {
  const { state, enter, nowIso, nextId } = store;
  return {
    async listServerFacts() {
      enter("listServerFacts");
      return state.facts.map((f) => ({ ...f }));
    },

    async addServerFact(adminSlackId, text) {
      enter("addServerFact");
      requirePlatformAdmin(store, adminSlackId);
      const clean = text.trim();
      if (clean === "" || longerThan(clean, 300)) throw invalid();
      if (state.facts.length >= 50) throw new SiteError("facts_full", 409);
      const fact: ServerFact = { id: nextId("fact"), text: clean, createdAt: nowIso() };
      state.facts.push(fact);
      return { id: fact.id };
    },

    async removeServerFact(adminSlackId, id) {
      enter("removeServerFact");
      requirePlatformAdmin(store, adminSlackId);
      const at = state.facts.findIndex((f) => f.id === id);
      if (at < 0) throw new SiteError("not_found", 404);
      state.facts.splice(at, 1);
    },
  };
}

type MemoryFakes = Pick<SiteClient, "memory" | "setMemoryConsent" | "forgetMemory" | "rememberFacts" | "rememberTraits">;

// Learning is on unless the person turned it off; turning it off removes their facts, and the oldest is dropped past 100.
function memoryFakes(store: Store): MemoryFakes {
  const { state, enter, nowIso, nextId } = store;
  return {
    async memory(slackId, viewerSlackId, reason) {
      enter("memory");
      if (viewerSlackId !== slackId && !reason) throw invalid();
      const facts = state.memory.get(slackId) ?? [];
      return { optedIn: !state.memoryOptOuts.has(slackId), facts: facts.map((f) => ({ ...f })) };
    },

    async setMemoryConsent(slackId, optedIn) {
      enter("setMemoryConsent");
      if (optedIn) {
        state.memoryOptOuts.delete(slackId);
        return;
      }
      state.memoryOptOuts.add(slackId);
      state.memory.delete(slackId);
    },

    async forgetMemory(slackId, id) {
      enter("forgetMemory");
      const kept = state.memory.get(slackId) ?? [];
      const left = id === undefined ? [] : kept.filter((f) => f.id !== id);
      state.memory.set(slackId, left);
      return { removed: kept.length - left.length };
    },

    async rememberFacts(slackId, facts) {
      enter("rememberFacts");
      if (state.memoryOptOuts.has(slackId)) return { stored: 0 };
      const kept = state.memory.get(slackId) ?? [];
      const at = nowIso();
      for (const fact of facts) {
        const text = fact.text.trim().slice(0, 300);
        if (text === "") continue;
        const same = kept.find((f) => f.text.toLowerCase() === text.toLowerCase());
        if (same) same.updatedAt = at;
        else kept.push({ id: nextId("mf"), text, sourceTs: fact.sourceTs, createdAt: at, updatedAt: at });
      }
      state.memory.set(slackId, kept.slice(-100));
      return { stored: facts.filter((f) => f.text.trim() !== "").length };
    },

    async rememberTraits(slackId, traits, sourceTs) {
      enter("rememberTraits");
      if (state.memoryOptOuts.has(slackId)) return { stored: 0 };
      const lead = "Communication style: ";
      const kept = (state.memory.get(slackId) ?? []).filter((f) => !f.text.startsWith(lead));
      const words = [...new Set(traits.map((t) => t.trim().toLowerCase()).filter((t) => t !== ""))].slice(0, 3);
      const at = nowIso();
      for (const word of words) kept.push({ id: nextId("mf"), text: `${lead}${word}`, sourceTs, createdAt: at, updatedAt: at });
      state.memory.set(slackId, kept.slice(-100));
      return { stored: words.length };
    },
  };
}

type StyleFakes = Pick<SiteClient, "style" | "setStyle" | "clearStyle" | "styleOptOuts" | "setStyleOptOut">;

function styleFakes(store: Store): StyleFakes {
  const { state, enter, nowIso } = store;
  return {
    async style() {
      enter("style");
      return { ...state.style };
    },

    async setStyle(notes) {
      enter("setStyle");
      const clean = notes.trim();
      if (clean === "" || longerThan(clean, 1500)) throw invalid();
      state.style = { notes: clean, updatedAt: nowIso() };
    },

    async clearStyle(adminSlackId) {
      enter("clearStyle");
      requirePlatformAdmin(store, adminSlackId);
      state.style = { notes: null, updatedAt: null };
    },

    async styleOptOuts() {
      enter("styleOptOuts");
      return [...state.styleOptOuts];
    },

    async setStyleOptOut(slackId, optedOut) {
      enter("setStyleOptOut");
      if (optedOut) state.styleOptOuts.add(slackId);
      else state.styleOptOuts.delete(slackId);
    },
  };
}

type SummaryFakes = Pick<SiteClient, "summary" | "putSummary" | "deleteSummaries">;

const summaryKey = (channelId: string, day: string): string => `${channelId}|${day}`;

function summaryFakes(store: Store): SummaryFakes {
  const { state, enter, nowIso } = store;
  return {
    async summary(channelId, day) {
      enter("summary");
      const row = state.summaries.get(summaryKey(channelId, day));
      return row ? { bullets: [...row.bullets], createdAt: row.createdAt } : null;
    },

    async putSummary(channelId, day, bullets) {
      enter("putSummary");
      const badBullet = bullets.some((b) => b.trim() === "" || longerThan(b, 300));
      if (bullets.length < 1 || bullets.length > 10 || badBullet) throw invalid();
      state.summaries.set(summaryKey(channelId, day), { channelId, day, bullets: [...bullets], createdAt: nowIso() });
    },

    async deleteSummaries(adminSlackId, channelId, day) {
      enter("deleteSummaries");
      requirePlatformAdmin(store, adminSlackId);
      let removed = 0;
      for (const [key, row] of state.summaries) {
        if (row.channelId === channelId && (day === undefined || row.day === day)) {
          state.summaries.delete(key);
          removed += 1;
        }
      }
      return { removed };
    },
  };
}

function emptyState(helpers: readonly string[]): FakeSite["state"] {
  return {
    tickets: new Map(),
    messages: [],
    helpers: new Set(helpers),
    persons: new Map(),
    ships: new Map(),
    outbox: [],
    outboxFailures: [],
    qa: new Map(),
    jobs: new Map(),
    similar: null,
    audit: [],
    facts: [],
    memory: new Map(),
    memoryOptOuts: new Set(),
    style: { notes: null, updatedAt: null },
    styleOptOuts: new Set(),
    summaries: new Map(),
    fulfillers: new Set(),
    orderAlerts: new Set(),
  };
}

// Fulfiller order alerts: a read answers the role and the setting; a write needs the role, as the platform's route does.
function fulfillerFakes({ state, enter }: Store): Pick<SiteClient, "fulfillerAlert" | "setFulfillerAlert"> {
  return {
    async fulfillerAlert(slackId) {
      enter("fulfillerAlert");
      return { fulfiller: state.fulfillers.has(slackId), on: state.orderAlerts.has(slackId) };
    },

    async setFulfillerAlert(slackId, on) {
      enter("setFulfillerAlert");
      if (!state.fulfillers.has(slackId)) throw new SiteError("not_fulfiller", 403);
      if (on) state.orderAlerts.add(slackId);
      else state.orderAlerts.delete(slackId);
      return { on };
    },
  };
}

export function createFakeSite(options: FakeSiteOptions = {}): FakeSite {
  const clock = options.clock ?? (() => new Date());
  let down = false;
  let seq = 0;
  const calls: string[] = [];
  const state = emptyState(options.helpers ?? []);
  for (const slackId of options.fulfillers ?? []) state.fulfillers.add(slackId);
  const store: Store = {
    state,
    linked: new Set(options.linkedSlackIds ?? []),
    admins: new Set(options.admins ?? []),
    enter: (name) => {
      calls.push(name);
      if (down) throw new SiteError("network", 0);
    },
    nowIso: () => clock().toISOString(),
    nextId: (prefix) => `${prefix}_${++seq}`,
  };

  return {
    setDown(value) {
      down = value;
    },
    calls,
    state,
    ...ticketFakes(store),
    ...ticketWriteFakes(store),
    ...peopleFakes(store),
    ...outboxFakes(store),
    ...docsFakes(store),
    ...jobFakes(store),
    ...statsAndAuditFakes(store),
    ...factFakes(store),
    ...memoryFakes(store),
    ...styleFakes(store),
    ...summaryFakes(store),
    ...fulfillerFakes(store),
  };
}
