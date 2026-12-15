// The real SiteClient: service-key calls to the site's /api/internal/bot routes (spec section 9). The HTTP rules (key,
// timeout, retries, errors) are in transport.ts. API: createSiteClient({ baseUrl, serviceKey, fetch?, timeoutMs?, retryDelayMs? })
// -> SiteClient.
// Lookups that can legitimately miss (404) resolve to null. Every other failure throws SiteError(code, status).
import {
  type DailySummary,
  type JobKind,
  type JobRow,
  type MemoryFact,
  type MemoryView,
  type OutboxItem,
  type PersonView,
  type QaRow,
  type ServerFact,
  type ShipView,
  type SiteClient,
  type StyleNotes,
  type TicketRow,
  type TicketStats,
  SiteError,
} from "../types";
import { createTransport, type Transport, type TransportOptions } from "./transport";

export type SiteClientOptions = TransportOptions;

const enc = (id: string) => encodeURIComponent(id);

type TicketCalls = Pick<SiteClient, "createTicket" | "getTicket" | "findTicketByMessage" | "updateTicket" | "addTicketMessage" | "listOpenTickets" | "similarTicket">;

function ticketCalls({ call, lookup, list, field }: Transport): TicketCalls {
  return {
    createTicket: async (input) => {
      const body = await call<{ ticket: TicketRow; linked: boolean }>("POST", "tickets", { body: input });
      return { ticket: field<TicketRow>(body, "ticket"), linked: Boolean(body.linked) };
    },
    getTicket: (id) => lookup<TicketRow>(`tickets/${enc(id)}`, undefined, "ticket"),
    findTicketByMessage: (channelId, messageTs) => lookup<TicketRow>("tickets", { channelId, messageTs }, "ticket"),
    updateTicket: async (id, patch) => field<TicketRow>(await call<unknown>("PATCH", `tickets/${enc(id)}`, { body: patch }), "ticket"),
    addTicketMessage: async (id, input) => {
      await call<unknown>("POST", `tickets/${enc(id)}/messages`, { body: input });
    },
    listOpenTickets: () => list<TicketRow>("tickets/open", "tickets"),
    similarTicket: (text) =>
      lookup<{ id: string; title: string | null; url: string }>("tickets/similar", undefined, "ticket", { text }),
  };
}

type PeopleCalls = Pick<SiteClient, "listHelpers" | "addHelper" | "removeHelper" | "person" | "lastShip" | "approvedShips">;

function peopleCalls({ call, lookup, list }: Transport): PeopleCalls {
  return {
    listHelpers: () => list<string>("helpers", "helpers"),
    addHelper: async (adminSlackId, slackId) => {
      await call<unknown>("POST", "helpers", { body: { slackId, adminSlackId } });
    },
    removeHelper: async (adminSlackId, slackId) => {
      // The platform reads the admin id from the query on this route, because DELETE bodies are unreliable.
      await call<unknown>("DELETE", `helpers/${enc(slackId)}`, { query: { adminSlackId } });
    },
    person: (slackId) => call<PersonView>("GET", "person", { query: { slackId } }),
    lastShip: (slackId) => lookup<ShipView>("ships/last", { slackId }, "ship"),
    approvedShips: (slackId) => list<ShipView>("ships/approved", "ships", { slackId }),
  };
}

type OutboxCalls = Pick<SiteClient, "outbox" | "ackOutbox" | "failOutbox">;

function outboxCalls({ call, list }: Transport): OutboxCalls {
  return {
    // GET /outbox claims and leases rows, so retrying it after a lost response could claim a second batch.
    outbox: () => list<OutboxItem>("outbox", "items", undefined, { safeToRetry: false }),
    ackOutbox: async (id) => {
      await call<unknown>("POST", `outbox/${enc(id)}/ack`);
    },
    failOutbox: async (id, code, final) => {
      await call<unknown>("POST", `outbox/${enc(id)}/fail`, { body: { code, final } });
    },
  };
}

type FulfillerCalls = Pick<SiteClient, "fulfillerAlert" | "setFulfillerAlert">;

// Both flags must be a boolean, or the whole answer is refused.
function parseFulfiller(value: unknown): { fulfiller: boolean; on: boolean } {
  const v = value as Partial<Record<"fulfiller" | "on", unknown>> | null | undefined;
  if (!v || typeof v.fulfiller !== "boolean" || typeof v.on !== "boolean") throw new SiteError("bad_response", 200);
  return { fulfiller: v.fulfiller, on: v.on };
}

function fulfillerCalls({ call }: Transport): FulfillerCalls {
  return {
    fulfillerAlert: async (slackId) => parseFulfiller(await call<unknown>("GET", "fulfiller-alerts", { query: { slackId } })),
    // The site answers the setting it now holds. A reply that is not a fulfiller, or that is not the setting asked for, is a contract break.
    setFulfillerAlert: async (slackId, on) => {
      const parsed = parseFulfiller(await call<unknown>("PUT", "fulfiller-alerts", { body: { slackId, on } }));
      if (!parsed.fulfiller || parsed.on !== on) throw new SiteError("bad_response", 200);
      return { on: parsed.on };
    },
  };
}

type DocsCalls = Pick<SiteClient, "qaGet" | "qaPut">;

function docsCalls({ call, lookup }: Transport): DocsCalls {
  return {
    qaGet: (question) => lookup<QaRow>("qa", undefined, "qa", { question }),
    qaPut: async (row) => {
      await call<unknown>("PUT", "qa", { body: row });
    },
  };
}

type JobCalls = Pick<SiteClient, "listJobs" | "createJob" | "finishJob" | "countJobs">;

function jobCalls({ call, list, field }: Transport): JobCalls {
  return {
    listJobs: () => list<JobRow>("jobs", "jobs"),
    createJob: async (input) => field<JobRow>(await call<unknown>("POST", "jobs", { body: input }), "job"),
    finishJob: async (id) => {
      await call<unknown>("DELETE", `jobs/${enc(id)}`);
    },
    // The site has no count route; the pending list is short (every job runs within 24 hours), so count it here.
    countJobs: async (ownerSlackId, kind: JobKind) => {
      const jobs = await list<JobRow>("jobs", "jobs");
      return jobs.filter((job) => job.ownerSlackId === ownerSlackId && job.kind === kind).length;
    },
  };
}

type StatsCalls = Pick<SiteClient, "ticketStats" | "recordAudit">;

const isCount = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;

// Every field is checked. One bad field fails the whole read, so a helper never sees part of the numbers.
function parseStats(value: unknown): TicketStats {
  const v = value as Partial<Record<keyof TicketStats, unknown>> | null | undefined;
  if (!v) throw new SiteError("bad_response", 200);
  if (!isCount(v.total) || !isCount(v.open)) throw new SiteError("bad_response", 200);
  if (!isCount(v.resolved) || typeof v.asOf !== "string" || Number.isNaN(Date.parse(v.asOf))) throw new SiteError("bad_response", 200);
  return { total: v.total, open: v.open, resolved: v.resolved, asOf: v.asOf };
}

function statsCalls({ call }: Transport): StatsCalls {
  return {
    ticketStats: async () => parseStats(await call<unknown>("GET", "tickets/stats")),
    // Writes are never retried. The site answers { ok: true }; anything else is a contract break.
    recordAudit: async (entry) => {
      const body = await call<{ ok?: unknown } | undefined>("POST", "audit", { body: entry });
      if (body?.ok !== true) throw new SiteError("bad_response", 200);
    },
  };
}

// A write answers { ok: true }. Anything else is a contract break, so it is never read as success.
function requireOk(body: unknown): void {
  if ((body as { ok?: unknown } | null | undefined)?.ok !== true) throw new SiteError("bad_response", 200);
}

// A write that counts what it changed answers { ok: true, <key>: count }.
function countWrite(body: unknown, key: string): number {
  requireOk(body);
  const count = (body as Record<string, unknown>)[key];
  if (!isCount(count)) throw new SiteError("bad_response", 200);
  return count;
}

type ServerFactCalls = Pick<SiteClient, "listServerFacts" | "addServerFact" | "removeServerFact">;

function serverFactCalls({ call, list }: Transport): ServerFactCalls {
  return {
    listServerFacts: () => list<ServerFact>("facts", "facts"),
    addServerFact: async (adminSlackId, text) => {
      const body = await call<unknown>("POST", "facts", { body: { adminSlackId, text } });
      requireOk(body);
      const id = (body as { id?: unknown }).id;
      if (typeof id !== "string" || id === "") throw new SiteError("bad_response", 200);
      return { id };
    },
    removeServerFact: async (adminSlackId, id) => {
      requireOk(await call<unknown>("DELETE", "facts", { body: { adminSlackId, id } }));
    },
  };
}

// The memory read: the consent flag and the fact list must both have the right type, or the whole read fails.
function parseMemory(value: unknown): MemoryView {
  const v = value as Partial<Record<keyof MemoryView, unknown>> | null | undefined;
  if (!v || typeof v.optedIn !== "boolean" || !Array.isArray(v.facts)) throw new SiteError("bad_response", 200);
  return { optedIn: v.optedIn, facts: v.facts as MemoryFact[] };
}

type MemoryCalls = Pick<SiteClient, "memory" | "setMemoryConsent" | "forgetMemory">;

function memoryCalls({ call }: Transport): MemoryCalls {
  return {
    // A POST so the reason (free text that can name the person) is never in a URL. A read, so it is retried like a GET.
    memory: async (slackId, viewerSlackId, reason) =>
      parseMemory(await call<unknown>("POST", "memory", { body: { slackId, viewerSlackId, reason }, safeToRetry: true })),
    setMemoryConsent: async (slackId, optedIn) => {
      requireOk(await call<unknown>("POST", "memory/consent", { body: { slackId, optedIn } }));
    },
    forgetMemory: async (slackId, id) => ({ removed: countWrite(await call<unknown>("DELETE", "memory", { body: { slackId, id } }), "removed") }),
  };
}

// The tone notes: both fields are a string or null, and a set updatedAt is a date.
function parseStyle(value: unknown): StyleNotes {
  const v = value as Partial<Record<keyof StyleNotes, unknown>> | null | undefined;
  const notesOk = v?.notes === null || typeof v?.notes === "string";
  const stampOk = v?.updatedAt === null || (typeof v?.updatedAt === "string" && !Number.isNaN(Date.parse(v.updatedAt)));
  if (!v || !notesOk || !stampOk) throw new SiteError("bad_response", 200);
  return { notes: v.notes as string | null, updatedAt: v.updatedAt as string | null };
}

type StyleCalls = Pick<SiteClient, "style" | "setStyle" | "clearStyle" | "styleOptOuts" | "setStyleOptOut">;

function styleCalls({ call, list }: Transport): StyleCalls {
  return {
    style: async () => parseStyle(await call<unknown>("GET", "style")),
    setStyle: async (notes) => {
      requireOk(await call<unknown>("PUT", "style", { body: { notes } }));
    },
    clearStyle: async (adminSlackId) => {
      requireOk(await call<unknown>("DELETE", "style", { body: { adminSlackId } }));
    },
    styleOptOuts: () => list<string>("style/optouts", "slackIds"),
    setStyleOptOut: async (slackId, optedOut) => {
      requireOk(await call<unknown>("POST", "style/optouts", { body: { slackId, optedOut } }));
    },
  };
}

// A day with no summary answers { summary: null }, which is a real answer. A 404 is not: it throws like any other failure.
function parseSummary(value: unknown): DailySummary | null {
  if (value === null) return null;
  const v = value as Partial<Record<keyof DailySummary, unknown>> | undefined;
  if (!v || !Array.isArray(v.bullets) || typeof v.createdAt !== "string") throw new SiteError("bad_response", 200);
  return { bullets: v.bullets as string[], createdAt: v.createdAt };
}

type SummaryCalls = Pick<SiteClient, "summary" | "putSummary" | "deleteSummaries">;

function summaryCalls({ call, field }: Transport): SummaryCalls {
  return {
    summary: async (channelId, day) => parseSummary(field<unknown>(await call<unknown>("GET", "summaries", { query: { channelId, day } }), "summary")),
    putSummary: async (channelId, day, bullets) => {
      requireOk(await call<unknown>("PUT", "summaries", { body: { channelId, day, bullets } }));
    },
    deleteSummaries: async (adminSlackId, channelId, day) => ({
      removed: countWrite(await call<unknown>("DELETE", "summaries", { body: { adminSlackId, channelId, day } }), "removed"),
    }),
  };
}

export function createSiteClient(options: SiteClientOptions): SiteClient {
  const transport = createTransport(options);
  return {
    ...ticketCalls(transport),
    ...peopleCalls(transport),
    ...outboxCalls(transport),
    ...fulfillerCalls(transport),
    ...docsCalls(transport),
    ...jobCalls(transport),
    ...statsCalls(transport),
    ...serverFactCalls(transport),
    ...memoryCalls(transport),
    ...styleCalls(transport),
    ...summaryCalls(transport),
  };
}
