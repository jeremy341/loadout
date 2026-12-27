import { describe, expect, test } from "bun:test";
import type { db } from "./db";
import { Prisma } from "../generated/prisma/client";

type Row = Record<string, unknown>;
type State = Record<string, Row[]>;

function matches(row: Row, where: Row = {}): boolean {
  if (Array.isArray(where.OR) && !(where.OR as Row[]).some((part) => matches(row, part))) return false;
  if (Array.isArray(where.AND) && !(where.AND as Row[]).every((part) => matches(row, part))) return false;
  for (const [key, expected] of Object.entries(where)) {
    if (key === "OR" || key === "AND") continue;
    const actual = row[key];
    if (expected && typeof expected === "object" && !(expected instanceof Date)) {
      const filter = expected as Row;
      if ("in" in filter && !(filter.in as unknown[]).includes(actual)) return false;
      if ("startsWith" in filter && !(typeof actual === "string" && actual.startsWith(String(filter.startsWith)))) return false;
      if ("lte" in filter && !(actual instanceof Date && filter.lte instanceof Date && actual <= filter.lte)) return false;
      if ("lt" in filter && !(actual instanceof Date && filter.lt instanceof Date && actual < filter.lt)) return false;
      if (Object.keys(filter).every((name) => ["in", "startsWith", "lte", "lt"].includes(name))) continue;
    }
    if (actual !== expected) return false;
  }
  return true;
}

function fakeClient(initial: State, events: string[] = []) {
  let state = structuredClone(initial);
  let transactions = 0;
  const tx = new Proxy({
    $queryRaw: async () => [],
    $executeRaw: async (_sql: TemplateStringsArray, ...values: unknown[]) => {
      if (typeof values[0] === "string" && values[0].startsWith("journal-media:")) events.push(`lock:${values[0]}`);
      return 1;
    },
  }, {
    get(target, key: string) {
      if (key in target) return target[key as keyof typeof target];
      return new Proxy({}, {
        get(_model, method: string) {
          return async (args: { where?: Row; data?: Row } = {}) => {
            const rows = state[key] ?? (state[key] = []);
            if (method === "findUnique") return rows.find((row) => matches(row, args.where)) ?? null;
            if (method === "findMany") {
              if (key === "journalMedia") events.push("media-path-snapshot");
              return key === "journalMedia" ? [...rows] : rows.filter((row) => matches(row, args.where));
            }
            if (method === "create") {
              const row = { ...args.data };
              rows.push(row);
              return row;
            }
            if (method === "update") {
              const row = rows.find((item) => matches(item, args.where));
              if (!row) throw new Error("row missing");
              Object.assign(row, args.data);
              return row;
            }
            if (method === "updateMany") {
              const found = rows.filter((row) => matches(row, args.where));
              for (const row of found) Object.assign(row, args.data);
              return { count: found.length };
            }
            if (method === "upsert") {
              const row = { ...(args as unknown as { create: Row }).create };
              rows.push(row);
              return row;
            }
            if (method === "deleteMany") {
              const remaining = rows.filter((row) => !matches(row, args.where));
              const count = rows.length - remaining.length;
              state[key] = remaining;
              return { count };
            }
            throw new Error(`unexpected fake Prisma method ${key}.${method}`);
          };
        },
      });
    },
  });
  const client = {
    $transaction: async <T>(run: (transaction: unknown) => Promise<T>): Promise<T> => {
      transactions += 1;
      const before = structuredClone(state);
      try {
        events.push("transaction-start");
        const result = await run(tx);
        events.push("transaction-commit");
        return result;
      } catch (error) {
        events.push("transaction-rollback");
        state = before;
        throw error;
      }
    },
  };
  return {
    client: client as unknown as ReturnType<typeof db>,
    get state() { return state; },
    get transactions() { return transactions; },
  };
}

const NOW = new Date("2026-12-08T12:00:00.000Z");
const requestedAt = new Date("2026-11-24T12:00:00.000Z");
const initialState = (): State => ({
  person: [{
    id: "person-1", email: "builder@example.test", displayName: "Builder Name", handle: "builder", bio: "private bio",
    birthday: new Date("2010-01-02T00:00:00.000Z"), hcaId: "hca-1", hcaSyncedAt: NOW, verificationStatus: "verified", hcaHasAddress: true,
    slackId: "U0123456789", avatar: { url: "private" }, statsVisible: true, bannedAt: null, banReason: null, createdAt: requestedAt,
  }],
  erasureRequest: [{ id: "request-1", personId: "person-1", status: "requested", requestedAt, scheduledFor: NOW, completedAt: null }],
  session: [{ id: "session-1", personId: "person-1", tokenHash: "session-hash" }],
  apiKey: [{ id: "key-1", personId: "person-1", hash: "key-hash" }],
  mcpToken: [{ id: 1, personId: "person-1", tokenHash: "mcp-hash" }, { id: 2, personId: "person-2", tokenHash: "other-hash" }],
  hackatimeLink: [{ personId: "person-1", hackatimeUserId: "hackatime-1", accessTokenEncrypted: "enc-access", refreshTokenEncrypted: "enc-refresh" }],
  hackatimeOAuthAttempt: [{ id: "attempt-1", personId: "person-1" }, { id: "attempt-2", personId: "person-2" }],
  project: [{
    id: "project-1", ownerId: "person-1", title: "private project",
    capabilityStatement: "A private technical claim", openSourceLicense: "MIT", researchMode: true,
    aiUseCategories: ["code-generation"], aiEstimatedPercent: 82, aiGeneratedDescription: "Private declaration",
  }],
  customOrder: [{
    id: "custom-order-1", personId: "person-1", itemName: "private item", supplierUrl: "https://private.example/item",
    specifications: "private specifications", technicalUse: "private use", projectUrl: "https://private.example/project",
    country: "DE", status: "accepted",
  }],
  customOrderQuote: [{ id: "quote-1", orderId: "custom-order-1", createdById: "person-1", exactItem: "quoted item", baseOre: 100 }],
  customOrderAcceptance: [{ customOrderId: "custom-order-1", personId: "person-1", quoteId: "quote-1", totalOre: 100, requisitionTrack: null, acceptedAt: NOW }],
  customOrderEvent: [
    { id: "custom-event-1", orderId: "custom-order-1", actorId: "person-1", actorType: "participant", note: "private participant note" },
    { id: "custom-event-2", orderId: "custom-order-1", actorId: "staff-1", actorType: "reviewer", note: "private reviewer note" },
    { id: "custom-event-3", orderId: "custom-order-2", actorId: "person-1", actorType: "reviewer", note: "private staff note" },
  ],
  projectCollaborator: [
    { projectId: "project-2", personId: "person-2", status: "accepted", invitedById: "person-1" },
    { projectId: "project-3", personId: "person-1", status: "accepted", invitedById: "person-2" },
  ],
  journalMedia: [{ id: "media-1", path: "uploads/person-1.png", projectId: "project-1" }],
  botMemoryFact: [{ id: "memory-1", slackId: "U0123456789", text: "private memory" }],
  botMemoryConsent: [{ slackId: "U0123456789", optedIn: true }],
  botStyleOptOut: [{ slackId: "U0123456789" }],
  botJob: [{ id: "bot-job-1", ownerSlackId: "U0123456789", payload: { text: "private" } }],
  botOutbox: [
    { id: "dm-1", slackId: "U0123456789", kind: "notice", text: "private message" },
    { id: "reply-1", slackId: "C0123456789", kind: "ticket-reply:ticket-1", text: "private ticket reply" },
    { id: "order-alert-1", slackId: "U0987654321", kind: "notice:order-alert", dedupeKey: "notice:order-alert:custom-order-1:fulfiller-1", text: "Custom Order: private item", status: "pending" },
  ],
  botHelper: [
    { slackId: "U0123456789", addedBy: "owner" },
    { slackId: "U0987654321", addedBy: "U0123456789" },
  ],
  botFact: [{ id: "fact-1", addedBy: "U0123456789", text: "program fact" }],
  ticket: [{ id: "ticket-1", channelId: "C0123456789", messageTs: "1712345.000", authorSlackId: "U0123456789", authorPersonId: "person-1", title: "private title", text: "private ticket", status: "open", claimedBy: null, closedBy: null }],
  ticketMessage: [{ id: "message-1", ticketId: "ticket-1", slackTs: "1712346.000", authorKind: "person", authorSlackId: "U0123456789", text: "private message" }],
  ledgerEntry: [{ id: "ledger-1", personId: "person-1", amountOre: 45, status: "confirmed", kind: "credit", reason: "private reason", projectId: "project-1" }],
  shopOrder: [{ id: "order-1", personId: "person-1", number: "ORD-1", region: "private region", shipTo: "sealed address", trackingNumber: "private tracking", carrier: "private carrier", supplier: "private supplier", shippedById: "person-1" }],
  rateLimitHit: [
    { key: "export:person-1:day", windowStart: NOW, count: 1 },
    { key: "api-key:key-1:minute", windowStart: NOW, count: 2 },
    { key: "api-ip:203.0.113.1:minute", windowStart: NOW, count: 3 },
  ],
  statSnapshot: [{
    day: new Date("2026-12-08T00:00:00.000Z"),
    kind: "leaderboard-week",
    data: { rows: [{ rank: 1, personId: "person-1", handle: "builder", hours: 2 }, { rank: 2, personId: "person-2", handle: "another", hours: 1 }] },
  }],
  report: [{ id: "report-1", reporterId: "person-2", targetType: "Project", targetId: "project-1", reason: "privacy", detail: "private report detail", anonymous: false }],
  auditEvent: [
    { id: "audit-1", actorId: "staff-1", action: "project.update", targetType: "project", targetId: "project-1", reason: "private project reason", before: { title: "private project" }, after: null },
    { id: "audit-2", actorId: "slack:U0123456789", action: "bot.memory.view", targetType: "person", targetId: "U0123456789", reason: "private memory reason", before: null, after: { slackId: "U0123456789" } },
    { id: "audit-3", actorId: "staff-1", action: "custom_order.submitted", targetType: "CustomOrder", targetId: "custom-order-1", reason: "private custom order reason", before: null, after: { itemName: "private item", country: "DE" } },
  ],
});

const { completeErasureRequest } = await import("./privacy-erasure");

describe("completeErasureRequest", () => {
  test("locks affected projects before snapshotting media and removes files after commit", async () => {
    const events: string[] = [];
    const fake = fakeClient(initialState(), events);

    await completeErasureRequest({ requestId: "request-1", now: NOW, graceDays: 14 }, {
      client: fake.client,
      removeMedia: async (path: string) => { events.push(`remove:${path}`); },
    });

    expect(events.indexOf("lock:journal-media:project-1")).toBeGreaterThanOrEqual(0);
    expect(events.indexOf("lock:journal-media:project-1")).toBeLessThan(events.indexOf("media-path-snapshot"));
    expect(events.indexOf("transaction-commit")).toBeLessThan(events.indexOf("remove:uploads/person-1.png"));
  });

  test("completes once and makes a rerun a no-op", async () => {
    const fake = fakeClient(initialState());
    const removed: string[] = [];
    const deps = { client: fake.client, removeMedia: async (path: string) => { removed.push(path); }, revokeHackatime: async () => {} };

    expect(await completeErasureRequest({ requestId: "request-1", now: NOW, graceDays: 14 }, deps)).toBe(true);
    expect(await completeErasureRequest({ requestId: "request-1", now: NOW, graceDays: 14 }, deps)).toBe(false);
    expect(fake.state.erasureRequest[0]).toMatchObject({ status: "done", completedAt: NOW });
    expect(fake.state.auditEvent).toHaveLength(4);
    expect(fake.state.auditEvent.some((row) => row.action === "person.erasure_completed")).toBe(true);
    expect(removed).toEqual(["uploads/person-1.png"]);
    expect(fake.transactions).toBe(2);
  });

  test("completes the request when post-commit media cleanup fails", async () => {
    const fake = fakeClient(initialState());
    let attempts = 0;
    const logged: string[] = [];
    const previousWarn = console.warn;
    console.warn = (...args: unknown[]) => { logged.push(args.map(String).join(" ")); };
    const deps = {
      client: fake.client,
      removeMedia: async (path: string) => {
        attempts += 1;
        throw new Error(`storage unavailable for ${path}`);
      },
    };
    try {
      expect(await completeErasureRequest({ requestId: "request-1", now: NOW, graceDays: 14 }, deps)).toBe(true);
      expect(attempts).toBe(1);
      expect(fake.state.erasureRequest[0].status).toBe("done");
      expect(fake.state.person[0].email).toMatch(/@invalid\.invalid$/);
      expect(logged).toEqual(["person.erasure_media_cleanup_failed"]);
      expect(logged.join(" ")).not.toContain("uploads/person-1.png");
    } finally {
      console.warn = previousWarn;
    }
  });

  test("revokes credentials, keeps accounting rows, and anonymizes their personal fields", async () => {
    const fake = fakeClient(initialState());
    await completeErasureRequest({ requestId: "request-1", now: NOW, graceDays: 14 }, {
      client: fake.client,
      removeMedia: async () => {},
    });

    expect(fake.state.session).toEqual([]);
    expect(fake.state.apiKey).toEqual([]);
    expect(fake.state.mcpToken).toEqual([{ id: 2, personId: "person-2", tokenHash: "other-hash" }]);
    expect(fake.state.hackatimeLink).toEqual([]);
    expect(fake.state.project).toEqual([]);
    expect(fake.state.hackatimeOAuthAttempt).toEqual([{ id: "attempt-2", personId: "person-2" }]);
    expect(fake.state.botMemoryFact).toEqual([]);
    expect(fake.state.botMemoryConsent).toEqual([]);
    expect(fake.state.botStyleOptOut).toEqual([]);
    expect(fake.state.botJob).toEqual([]);
    expect(fake.state.botOutbox).toEqual([]);
    expect(fake.state.botHelper).toEqual([{ slackId: "U0987654321", addedBy: "erased" }]);
    expect(fake.state.botFact).toEqual([{ id: "fact-1", addedBy: "erased", text: "program fact" }]);
    expect(fake.state.ticket[0]).toMatchObject({ channelId: "erased", messageTs: "erased-ticket-1", authorSlackId: "erased", title: null, text: "Account erased" });
    expect(fake.state.ticketMessage[0]).toMatchObject({ slackTs: null, authorSlackId: null, text: "Account erased" });
    expect(fake.state.ledgerEntry).toHaveLength(1);
    expect(fake.state.ledgerEntry[0]).toMatchObject({ personId: "person-1", amountOre: 45, status: "confirmed", reason: "Account erased", projectId: null });
    expect(fake.state.shopOrder).toHaveLength(1);
    expect(fake.state.shopOrder[0]).toMatchObject({ personId: "person-1", number: "ORD-1", region: null, shipTo: null, trackingNumber: null, carrier: null, supplier: null, shippedById: null, note: null, cancelReason: null, deliveryCode: null });
    expect(fake.state.customOrder).toEqual([{
      id: "custom-order-1", personId: "person-1", itemName: null, supplierUrl: null, specifications: null,
      technicalUse: null, projectUrl: null, country: null, status: "accepted", shipTo: null, trackingNumber: null, carrier: null,
    }]);
    expect(fake.state.customOrderQuote).toEqual([{ id: "quote-1", orderId: "custom-order-1", createdById: "system", exactItem: "quoted item", baseOre: 100 }]);
    expect(fake.state.customOrderAcceptance).toEqual([
      { customOrderId: "custom-order-1", personId: "person-1", quoteId: "quote-1", totalOre: 100, requisitionTrack: null, acceptedAt: NOW },
    ]);
    expect(fake.state.customOrderEvent).toEqual([
      { id: "custom-event-1", orderId: "custom-order-1", actorId: "system", actorType: "participant", note: "Account erased" },
      { id: "custom-event-2", orderId: "custom-order-1", actorId: "staff-1", actorType: "reviewer", note: "Account erased" },
      { id: "custom-event-3", orderId: "custom-order-2", actorId: "system", actorType: "reviewer", note: "Account erased" },
    ]);
    expect(fake.state.projectCollaborator).toEqual([
      { projectId: "project-2", personId: "person-2", status: "accepted", invitedById: "erased" },
    ]);
    expect(fake.state.person[0]).toMatchObject({ displayName: "Deleted account", handle: null, bio: null, birthday: null, hcaId: null, hcaHasAddress: null, slackId: null, statsVisible: false });
    expect(fake.state.person[0].email).toMatch(/@invalid\.invalid$/);
    expect(fake.state.rateLimitHit.map(({ key }) => key)).toEqual(["api-ip:203.0.113.1:minute"]);
    expect(fake.state.statSnapshot[0].data).toEqual({ rows: [{ rank: 1, personId: "person-2", handle: "another", hours: 1 }] });
    expect(fake.state.report[0]).toMatchObject({ targetType: "erased", targetId: "erased", detail: "", anonymous: true });
    expect(fake.state.auditEvent[0]).toMatchObject({ actorId: "system", targetType: "erasure", targetId: "account", reason: "Account data erased" });
    expect(fake.state.auditEvent[1]).toMatchObject({ actorId: "system", targetType: "erasure", targetId: "account", reason: "Account data erased" });
    expect(fake.state.auditEvent.find((row) => row.action === "person.erasure_completed")).toMatchObject({ actorId: "system", targetType: "system", targetId: "account-erasure", reason: "A scheduled account erasure was completed." });
    const customOrderAudit = fake.state.auditEvent.find((row) => row.action === "custom_order.submitted");
    expect(customOrderAudit).toMatchObject({ actorId: "system", targetType: "erasure", targetId: "account", reason: "Account data erased" });
    expect(customOrderAudit?.before).toBe(Prisma.DbNull);
    expect(customOrderAudit?.after).toBe(Prisma.DbNull);
    expect(JSON.stringify(fake.state.auditEvent)).not.toContain("person-1");
    expect(JSON.stringify(fake.state.auditEvent)).not.toContain("U0123456789");
    expect(JSON.stringify(fake.state.auditEvent)).not.toContain("request-1");
    expect(JSON.stringify(fake.state.auditEvent)).not.toContain("private project");
    expect(JSON.stringify(fake.state.auditEvent)).not.toContain("private memory");
    expect(JSON.stringify(fake.state.auditEvent)).not.toContain("private item");
    expect(JSON.stringify(fake.state.customOrder)).not.toContain("private");
    expect(JSON.stringify(fake.state.customOrderEvent)).not.toContain("private");
  });

  test("does not process a request before the configured grace period", async () => {
    const fake = fakeClient(initialState());
    const dueAt = new Date(requestedAt.getTime() + 14 * 86_400_000);

    expect(await completeErasureRequest({ requestId: "request-1", now: new Date(dueAt.getTime() - 1), graceDays: 14 }, {
      client: fake.client,
      removeMedia: async () => { throw new Error("must not touch media"); },
    })).toBe(false);
    expect(fake.state.erasureRequest[0].status).toBe("requested");
    expect(fake.state.person[0].email).toBe("builder@example.test");
  });
});

describe("Hackatime grant on erasure", () => {
  test("the stored tokens are deleted and handed to the upstream revoke once the erasure has committed", async () => {
    const fake = fakeClient(initialState());
    const revoked: unknown[] = [];
    expect(await completeErasureRequest({ requestId: "request-1", now: NOW, graceDays: 14 }, {
      client: fake.client,
      removeMedia: async () => {},
      revokeHackatime: async (tokens) => {
        expect(fake.state.erasureRequest[0].status).toBe("done");
        revoked.push(tokens);
      },
    })).toBe(true);
    expect(fake.state.hackatimeLink).toEqual([]);
    expect(revoked).toEqual([{ accessTokenEncrypted: "enc-access", refreshTokenEncrypted: "enc-refresh" }]);
  });

  test("nothing is revoked when the erasure does not commit", async () => {
    const fake = fakeClient(initialState());
    const revoked: unknown[] = [];
    const failedClient = { $transaction: async () => { throw new Error("database unavailable"); } } as never;
    await expect(completeErasureRequest({ requestId: "request-1", now: NOW, graceDays: 14 }, {
      client: failedClient,
      removeMedia: async () => {},
      revokeHackatime: async (tokens) => { revoked.push(tokens); },
    })).rejects.toThrow("database unavailable");
    expect(revoked).toEqual([]);
    expect(fake.state.hackatimeLink).toHaveLength(1);
  });

  test("a failed upstream revoke does not undo the erasure", async () => {
    const fake = fakeClient(initialState());
    expect(await completeErasureRequest({ requestId: "request-1", now: NOW, graceDays: 14 }, {
      client: fake.client,
      removeMedia: async () => {},
      revokeHackatime: async () => { throw new Error("provider down"); },
    })).toBe(true);
    expect(fake.state.erasureRequest[0].status).toBe("done");
    expect(fake.state.hackatimeLink).toEqual([]);
  });

  test("a person with no Hackatime link needs no revoke", async () => {
    const fake = fakeClient({ ...initialState(), hackatimeLink: [] });
    let calls = 0;
    await completeErasureRequest({ requestId: "request-1", now: NOW, graceDays: 14 }, {
      client: fake.client,
      removeMedia: async () => {},
      revokeHackatime: async () => { calls += 1; },
    });
    expect(calls).toBe(0);
  });
});
