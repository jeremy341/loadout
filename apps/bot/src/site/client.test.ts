import { describe, expect, test } from "bun:test";
import { SiteError } from "../types";
import { createSiteClient } from "./client";

type Seen = { url: string; method: string; headers: Record<string, string>; body: unknown };

// A scripted fetch: each entry answers one call in order. "throw" simulates a network failure,
// "hang" never answers (used for the timeout test).
type Step = { status: number; body?: unknown; text?: string } | "throw" | "hang";

function scripted(steps: Step[]) {
  const seen: Seen[] = [];
  let i = 0;
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const headers = Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>));
    seen.push({
      url: String(input),
      method: init?.method ?? "GET",
      headers,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    const step = steps[Math.min(i, steps.length - 1)] ?? { status: 200, body: null };
    i++;
    if (step === "throw") throw new TypeError("fetch failed");
    if (step === "hang") {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      });
    }
    const text = step.text ?? (step.body === undefined ? "" : JSON.stringify(step.body));
    return new Response(text, { status: step.status, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  return { fakeFetch, seen };
}

function client(steps: Step[], extra: { timeoutMs?: number } = {}) {
  const { fakeFetch, seen } = scripted(steps);
  const site = createSiteClient({
    baseUrl: "https://site.example.test/",
    serviceKey: "s".repeat(40),
    fetch: fakeFetch,
    retryDelayMs: 1,
    ...extra,
  });
  return { site, seen };
}

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (err) {
    if (err instanceof SiteError) return err.code;
    throw err;
  }
  return "no-error";
}

describe("createSiteClient: ticket stats and the audit record", () => {
  const stats = { total: 12, open: 4, resolved: 8, asOf: "2026-12-07T10:00:00.000Z" };

  test("reads the three ticket totals with a GET and the service key", async () => {
    const { site, seen } = client([{ status: 200, body: stats }]);
    expect(await site.ticketStats()).toEqual(stats);
    expect(seen[0]?.method).toBe("GET");
    expect(seen[0]?.url).toBe("https://site.example.test/api/internal/bot/tickets/stats");
    expect(seen[0]?.headers["x-loadout-service-key"]).toBe("s".repeat(40));
  });

  test("the stats read is retried once on a server error, like other reads", async () => {
    const { site, seen } = client([{ status: 503 }, { status: 200, body: stats }]);
    expect(await site.ticketStats()).toEqual(stats);
    expect(seen).toHaveLength(2);
  });

  test("a stats reply with a missing or non-numeric field is refused, never shown in part", async () => {
    expect(await codeOf(client([{ status: 200, body: { total: 3, open: 1, asOf: stats.asOf } }]).site.ticketStats())).toBe("bad_response");
    expect(await codeOf(client([{ status: 200, body: { ...stats, open: "4" } }]).site.ticketStats())).toBe("bad_response");
    expect(await codeOf(client([{ status: 200, body: { ...stats, total: -1 } }]).site.ticketStats())).toBe("bad_response");
    expect(await codeOf(client([{ status: 200, body: { ...stats, asOf: "not a date" } }]).site.ticketStats())).toBe("bad_response");
    expect(await codeOf(client([{ status: 200, text: "" }]).site.ticketStats())).toBe("bad_response");
  });

  test("a stats failure surfaces as a SiteError the caller can report", async () => {
    expect(await codeOf(client([{ status: 500 }, { status: 500 }]).site.ticketStats())).toBe("server_error");
  });

  test("posts an audit entry as JSON and accepts { ok: true }", async () => {
    const entry = { actorSlackId: "U0000000002", actorKind: "staff" as const, action: "helper_added" as const, targetSlackId: "U0000000003", result: "ok" as const };
    const { site, seen } = client([{ status: 200, body: { ok: true } }]);
    await site.recordAudit(entry);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.method).toBe("POST");
    expect(seen[0]?.url).toBe("https://site.example.test/api/internal/bot/audit");
    expect(seen[0]?.body).toEqual(entry);
  });

  test("an audit write is never retried, and a refusal is thrown", async () => {
    const entry = { actorSlackId: "U0000000002", actorKind: "staff" as const, action: "bot_message_deleted" as const, result: "error" as const, reason: "x" };
    const { site, seen } = client([{ status: 503 }, { status: 200, body: { ok: true } }]);
    expect(await codeOf(site.recordAudit(entry))).toBe("server_error");
    expect(seen).toHaveLength(1);
  });
});

describe("createSiteClient", () => {
  test("looks up the QA cache with a POST body, so the question is never in the URL", async () => {
    const row = { question: "what is ore", answer: "Ore is currency.", links: ["/docs/progress"], hits: 1, confirmedAt: "2026-12-01T00:00:00.000Z" };
    const { site, seen } = client([{ status: 200, body: { qa: row } }]);
    expect(await site.qaGet("what is ore")).toEqual(row);
    expect(seen[0]?.method).toBe("POST");
    expect(seen[0]?.url).toBe("https://site.example.test/api/internal/bot/qa");
    expect(seen[0]?.body).toEqual({ question: "what is ore" });
  });

  test("looks up a similar ticket with a POST body, retried once like the other lookups", async () => {
    const ticket = { id: "t1", title: "Login", url: "/review/tickets?t=t1" };
    const { site, seen } = client([{ status: 502 }, { status: 200, body: { ticket } }]);
    expect(await site.similarTicket("my login fails")).toEqual(ticket);
    expect(seen).toHaveLength(2);
    expect(seen[1]?.method).toBe("POST");
    expect(seen[1]?.url).toBe("https://site.example.test/api/internal/bot/tickets/similar");
    expect(seen[1]?.body).toEqual({ text: "my login fails" });
  });

  test("the QA lookup is retried once on a server error and resolves to null on a miss", async () => {
    const { site, seen } = client([{ status: 502 }, { status: 200, body: { qa: null } }]);
    expect(await site.qaGet("anything")).toBeNull();
    expect(seen).toHaveLength(2);
  });

  test("posts JSON to the bot route with the service key header", async () => {
    const ticket = { id: "t1", status: "open" };
    const { site, seen } = client([{ status: 200, body: { ticket, linked: true } }]);
    const result = await site.createTicket({ channelId: "C0000000001", messageTs: "1.2", authorSlackId: "U0000000001", text: "hi" });
    expect(result.linked).toBe(true);
    expect(seen[0]?.url).toBe("https://site.example.test/api/internal/bot/tickets");
    expect(seen[0]?.method).toBe("POST");
    expect(seen[0]?.headers["x-loadout-service-key"]).toBe("s".repeat(40));
    expect(seen[0]?.body).toEqual({ channelId: "C0000000001", messageTs: "1.2", authorSlackId: "U0000000001", text: "hi" });
  });

  test("a missing ticket is null, not an error", async () => {
    const { site } = client([{ status: 404, body: { error: "not_found" } }]);
    expect(await site.getTicket("nope")).toBeNull();
  });

  test("message lookups pass the channel and timestamp as query values", async () => {
    const { site, seen } = client([{ status: 200, body: null }]);
    expect(await site.findTicketByMessage("C0000000001", "1700000000.000100")).toBeNull();
    expect(seen[0]?.url).toBe(
      "https://site.example.test/api/internal/bot/tickets?channelId=C0000000001&messageTs=1700000000.000100",
    );
  });

  test("encodes ids in paths and sends the admin id in the query, where the platform reads it", async () => {
    const { site, seen } = client([{ status: 200, text: "" }]);
    await site.removeHelper("U0000000009", "U 1/2");
    expect(seen[0]?.url).toBe("https://site.example.test/api/internal/bot/helpers/U%201%2F2?adminSlackId=U0000000009");
    expect(seen[0]?.method).toBe("DELETE");
    expect(seen[0]?.body).toBeUndefined();
  });

  test("retries a GET once after a 503 and then succeeds", async () => {
    const { site, seen } = client([{ status: 503, body: {} }, { status: 200, body: { helpers: ["U0000000001"] } }]);
    expect(await site.listHelpers()).toEqual(["U0000000001"]);
    expect(seen.length).toBe(2);
  });

  test("does not retry the outbox claim route because GET leases items", async () => {
    const { site, seen } = client([{ status: 503 }, { status: 200, body: { items: [] } }]);
    expect(await codeOf(site.outbox())).toBe("server_error");
    expect(seen).toHaveLength(1);
  });

  test("does not retry a write on a 5xx", async () => {
    const { site, seen } = client([{ status: 503, body: {} }, { status: 200, body: {} }]);
    expect(await codeOf(site.addTicketMessage("t1", { authorKind: "person", text: "x" }))).toBe("server_error");
    expect(seen.length).toBe(1);
  });

  test("retries a GET once on a network error and reports network when it keeps failing", async () => {
    const { site, seen } = client(["throw", "throw"]);
    expect(await codeOf(site.listOpenTickets())).toBe("network");
    expect(seen.length).toBe(2);
  });

  test("times out and reports timeout", async () => {
    const { site } = client(["hang", "hang"], { timeoutMs: 20 });
    expect(await codeOf(site.person("U0000000001"))).toBe("timeout");
  });

  test("uses the short error code from the body when it is well formed", async () => {
    const { site } = client([{ status: 422, body: { error: "title_too_long" } }]);
    try {
      await site.updateTicket("t1", { title: "x" });
      throw new Error("expected a failure");
    } catch (err) {
      expect(err).toBeInstanceOf(SiteError);
      expect((err as SiteError).code).toBe("title_too_long");
      expect((err as SiteError).status).toBe(422);
    }
  });

  test("falls back to a status code when the body has no usable error", async () => {
    const { site } = client([{ status: 403, text: "<html>no</html>" }]);
    expect(await codeOf(site.person("U0000000001"))).toBe("forbidden");
    const { site: other } = client([{ status: 418, text: "" }]);
    expect(await codeOf(other.person("U0000000001"))).toBe("http_418");
  });

  test("a body that is not JSON is a bad_response", async () => {
    const { site } = client([{ status: 200, text: "<html>oops</html>" }]);
    expect(await codeOf(site.person("U0000000001"))).toBe("bad_response");
  });

  test("a list route that returns a non-array is a bad_response", async () => {
    const { site } = client([{ status: 200, body: { helpers: "nope" } }]);
    expect(await codeOf(site.listHelpers())).toBe("bad_response");
  });

  test("countJobs counts the owner's pending jobs of one kind from the jobs list", async () => {
    const jobs = [
      { id: "a", kind: "reminder", ownerSlackId: "U0000000001", runAt: "2026-11-19T10:00:00Z", payload: {} },
      { id: "b", kind: "reminder", ownerSlackId: "U0000000001", runAt: "2026-11-19T11:00:00Z", payload: {} },
      { id: "c", kind: "countdown", ownerSlackId: "U0000000001", runAt: "2026-11-19T11:00:00Z", payload: {} },
      { id: "d", kind: "reminder", ownerSlackId: "U0000000002", runAt: "2026-11-19T11:00:00Z", payload: {} },
    ];
    const { site, seen } = client([{ status: 200, body: { jobs } }]);
    expect(await site.countJobs("U0000000001", "reminder")).toBe(2);
    expect(seen[0]?.url).toBe("https://site.example.test/api/internal/bot/jobs");
  });

  test("answers wrapped in a named field are unwrapped", async () => {
    const { site } = client([{ status: 200, body: { ticket: { id: "t1" }, linked: true, created: true } }]);
    const made = await site.createTicket({ channelId: "C0000000001", messageTs: "1700000000.000100", authorSlackId: "U0000000001", text: "hello there" });
    expect(made.ticket.id).toBe("t1");
    expect(made.linked).toBe(true);
  });
});

const BASE = "https://site.example.test/api/internal/bot";
const ADMIN = "U0000000002";

describe("createSiteClient: community facts (W2.1)", () => {
  const fact = { id: "f1", text: "The help channel is for questions.", createdAt: "2026-12-07T10:00:00.000Z" };

  test("lists the facts with a GET and the service key", async () => {
    const { site, seen } = client([{ status: 200, body: { facts: [fact] } }]);
    expect(await site.listServerFacts()).toEqual([fact]);
    expect(seen[0]?.method).toBe("GET");
    expect(seen[0]?.url).toBe(`${BASE}/facts`);
    expect(seen[0]?.headers["x-loadout-service-key"]).toBe("s".repeat(40));
  });

  test("adds a fact with a POST of adminSlackId and text, and returns the id the site gave", async () => {
    const { site, seen } = client([{ status: 200, body: { ok: true, id: "f2" } }]);
    expect(await site.addServerFact(ADMIN, "A fact.")).toEqual({ id: "f2" });
    expect(seen[0]?.method).toBe("POST");
    expect(seen[0]?.url).toBe(`${BASE}/facts`);
    expect(seen[0]?.body).toEqual({ adminSlackId: ADMIN, text: "A fact." });
  });

  test("removes a fact with a DELETE of adminSlackId and id", async () => {
    const { site, seen } = client([{ status: 200, body: { ok: true } }]);
    await site.removeServerFact(ADMIN, "f1");
    expect(seen[0]?.method).toBe("DELETE");
    expect(seen[0]?.url).toBe(`${BASE}/facts`);
    expect(seen[0]?.body).toEqual({ adminSlackId: ADMIN, id: "f1" });
  });

  test("a write is never retried", async () => {
    const { site, seen } = client([{ status: 503 }, { status: 200, body: { ok: true, id: "f2" } }]);
    expect(await codeOf(site.addServerFact(ADMIN, "A fact."))).toBe("server_error");
    expect(seen).toHaveLength(1);
  });

  test("the platform's admin refusals and full list come through by code, and by status when the body is empty", async () => {
    expect(await codeOf(client([{ status: 403, body: { error: "forbidden" } }]).site.addServerFact(ADMIN, "x"))).toBe("forbidden");
    expect(await codeOf(client([{ status: 403 }]).site.removeServerFact(ADMIN, "f1"))).toBe("forbidden");
    expect(await codeOf(client([{ status: 503, body: { error: "admin_list_not_configured" } }]).site.addServerFact(ADMIN, "x"))).toBe("admin_list_not_configured");
    expect(await codeOf(client([{ status: 503 }]).site.removeServerFact(ADMIN, "f1"))).toBe("server_error");
    expect(await codeOf(client([{ status: 409, body: { error: "facts_full" } }]).site.addServerFact(ADMIN, "x"))).toBe("facts_full");
    expect(await codeOf(client([{ status: 409 }]).site.addServerFact(ADMIN, "x"))).toBe("conflict");
  });

  test("a missing fact and a bad request come through by code, and by status when the body is empty", async () => {
    expect(await codeOf(client([{ status: 404, body: { error: "not_found" } }]).site.removeServerFact(ADMIN, "f9"))).toBe("not_found");
    expect(await codeOf(client([{ status: 404 }]).site.removeServerFact(ADMIN, "f9"))).toBe("not_found");
    expect(await codeOf(client([{ status: 400, body: { error: "invalid_request" } }]).site.addServerFact(ADMIN, ""))).toBe("invalid_request");
    expect(await codeOf(client([{ status: 400 }]).site.addServerFact(ADMIN, ""))).toBe("bad_request");
  });

  test("an add that does not answer ok with a string id is a bad_response, never a success", async () => {
    expect(await codeOf(client([{ status: 200, body: { id: "f2" } }]).site.addServerFact(ADMIN, "x"))).toBe("bad_response");
    expect(await codeOf(client([{ status: 200, body: { ok: true } }]).site.addServerFact(ADMIN, "x"))).toBe("bad_response");
    expect(await codeOf(client([{ status: 200, body: { ok: true, id: "" } }]).site.addServerFact(ADMIN, "x"))).toBe("bad_response");
    expect(await codeOf(client([{ status: 200, text: "" }]).site.addServerFact(ADMIN, "x"))).toBe("bad_response");
  });

  test("a remove without ok is a bad_response, and a list that is not an array is too", async () => {
    expect(await codeOf(client([{ status: 200, body: {} }]).site.removeServerFact(ADMIN, "f1"))).toBe("bad_response");
    expect(await codeOf(client([{ status: 200, body: { facts: "none" } }]).site.listServerFacts())).toBe("bad_response");
  });

  test("a timeout and a network failure are reported as such, so a caller can say the outcome is unknown", async () => {
    expect(await codeOf(client(["throw", "throw"]).site.addServerFact(ADMIN, "x"))).toBe("network");
    expect(await codeOf(client(["hang"], { timeoutMs: 5 }).site.removeServerFact(ADMIN, "f1"))).toBe("timeout");
  });
});

describe("createSiteClient: memory, tone notes and summaries (W2.2, W2.4, W2.6)", () => {
  const memoryFact = { id: "m1", text: "Builds synths.", sourceTs: "1700000000.000100", createdAt: "2026-12-07T10:00:00.000Z", updatedAt: "2026-12-07T10:00:00.000Z" };

  // The reason is free text that can name the person under review, so it goes in the body, never in a URL a proxy could log.
  test("reads one person's memory with the viewer and the reason in a POST body", async () => {
    const { site, seen } = client([{ status: 200, body: { optedIn: true, facts: [memoryFact] } }]);
    expect(await site.memory("U0000000004", ADMIN, "review of a report")).toEqual({ optedIn: true, facts: [memoryFact] });
    expect(seen[0]?.method).toBe("POST");
    expect(seen[0]?.url).toBe(`${BASE}/memory`);
    expect(seen[0]?.body).toEqual({ slackId: "U0000000004", viewerSlackId: ADMIN, reason: "review of a report" });
  });

  test("a read by the person sends no reason", async () => {
    const { site, seen } = client([{ status: 200, body: { optedIn: false, facts: [] } }]);
    expect(await site.memory("U0000000004", "U0000000004")).toEqual({ optedIn: false, facts: [] });
    expect(seen[0]?.url).toBe(`${BASE}/memory`);
    expect(seen[0]?.body).toEqual({ slackId: "U0000000004", viewerSlackId: "U0000000004" });
  });

  test("a memory read is retried once on a 5xx, like the GET it replaces", async () => {
    const { site, seen } = client([{ status: 503 }, { status: 200, body: { optedIn: false, facts: [] } }]);
    expect(await site.memory("U0000000004", "U0000000004")).toEqual({ optedIn: false, facts: [] });
    expect(seen).toHaveLength(2);
  });

  test("a memory answer with a wrong shape is a bad_response", async () => {
    expect(await codeOf(client([{ status: 200, body: { optedIn: "yes", facts: [] } }]).site.memory("U1", "U1"))).toBe("bad_response");
    expect(await codeOf(client([{ status: 200, body: { optedIn: true } }]).site.memory("U1", "U1"))).toBe("bad_response");
    expect(await codeOf(client([{ status: 200, text: "" }]).site.memory("U1", "U1"))).toBe("bad_response");
  });

  test("the memory routes take their own field names: opt out and forget", async () => {
    const { site, seen } = client([
      { status: 200, body: { ok: true } },
      { status: 200, body: { ok: true, removed: 1 } },
    ]);
    await site.setMemoryConsent("U0000000004", false);
    expect(await site.forgetMemory("U0000000004", "m1")).toEqual({ removed: 1 });
    expect(seen.map((s) => `${s.method} ${s.url.replace(BASE, "")}`)).toEqual(["POST /memory/consent", "DELETE /memory"]);
    expect(seen[0]?.body).toEqual({ slackId: "U0000000004", optedIn: false });
    expect(seen[1]?.body).toEqual({ slackId: "U0000000004", id: "m1" });
  });

  test("forgetting without an id sends no id, so the platform removes every fact of the person", async () => {
    const { site, seen } = client([{ status: 200, body: { ok: true, removed: 3 } }]);
    expect(await site.forgetMemory("U0000000004")).toEqual({ removed: 3 });
    expect(seen[0]?.body).toEqual({ slackId: "U0000000004" });
  });

  test("a forget that does not count what it changed is a bad_response", async () => {
    expect(await codeOf(client([{ status: 200, body: { ok: true, removed: -1 } }]).site.forgetMemory("U1"))).toBe("bad_response");
  });

  test("reads the tone notes, and a row with no notes answers null for both fields", async () => {
    const { site, seen } = client([{ status: 200, body: { notes: null, updatedAt: null } }, { status: 200, body: { notes: "Short and friendly.", updatedAt: "2026-12-07T10:00:00.000Z" } }]);
    expect(await site.style()).toEqual({ notes: null, updatedAt: null });
    expect(await site.style()).toEqual({ notes: "Short and friendly.", updatedAt: "2026-12-07T10:00:00.000Z" });
    expect(seen[0]?.url).toBe(`${BASE}/style`);
    expect(await codeOf(client([{ status: 200, body: { notes: 5, updatedAt: null } }]).site.style())).toBe("bad_response");
  });

  test("saves the notes with a PUT of notes, and clears them with a DELETE of the admin", async () => {
    const { site, seen } = client([{ status: 200, body: { ok: true } }, { status: 200, body: { ok: true } }]);
    await site.setStyle("Short and friendly.");
    await site.clearStyle(ADMIN);
    expect(seen[0]?.method).toBe("PUT");
    expect(seen[0]?.body).toEqual({ notes: "Short and friendly." });
    expect(seen[1]?.method).toBe("DELETE");
    expect(seen[1]?.body).toEqual({ adminSlackId: ADMIN });
  });

  test("clearing the notes maps the platform's refusals", async () => {
    expect(await codeOf(client([{ status: 403, body: { error: "forbidden" } }]).site.clearStyle(ADMIN))).toBe("forbidden");
    expect(await codeOf(client([{ status: 503, body: { error: "admin_list_not_configured" } }]).site.clearStyle(ADMIN))).toBe("admin_list_not_configured");
  });

  test("lists the opt-outs, and sets one with a POST of slackId and optedOut", async () => {
    const { site, seen } = client([{ status: 200, body: { slackIds: ["U0000000004"] } }, { status: 200, body: { ok: true } }]);
    expect(await site.styleOptOuts()).toEqual(["U0000000004"]);
    await site.setStyleOptOut("U0000000004", true);
    expect(seen[0]?.url).toBe(`${BASE}/style/optouts`);
    expect(seen[1]?.method).toBe("POST");
    expect(seen[1]?.body).toEqual({ slackId: "U0000000004", optedOut: true });
  });

  test("a day with no summary answers null, but a 404 is an error, not a null answer", async () => {
    const { site, seen } = client([{ status: 200, body: { summary: null } }]);
    expect(await site.summary("C0000000003", "2026-12-07")).toBeNull();
    expect(seen[0]?.url).toBe(`${BASE}/summaries?channelId=C0000000003&day=2026-12-07`);
    expect(await codeOf(client([{ status: 404 }]).site.summary("C0000000003", "2026-12-07"))).toBe("not_found");
  });

  test("reads a day's bullets and time, and a summary answer without the summary field is a bad_response", async () => {
    const row = { bullets: ["Talked about synths."], createdAt: "2026-12-08T00:05:00.000Z" };
    expect(await client([{ status: 200, body: { summary: row } }]).site.summary("C0000000003", "2026-12-07")).toEqual(row);
    expect(await codeOf(client([{ status: 200, body: {} }]).site.summary("C0000000003", "2026-12-07"))).toBe("bad_response");
    expect(await codeOf(client([{ status: 200, body: { summary: { bullets: "one" } } }]).site.summary("C0000000003", "2026-12-07"))).toBe("bad_response");
  });

  test("puts bullets with a PUT, and deletes with a DELETE of the admin, the channel and an optional day", async () => {
    const { site, seen } = client([{ status: 200, body: { ok: true } }, { status: 200, body: { ok: true, removed: 1 } }, { status: 200, body: { ok: true, removed: 4 } }]);
    await site.putSummary("C0000000003", "2026-12-07", ["One."]);
    expect(seen[0]?.method).toBe("PUT");
    expect(seen[0]?.body).toEqual({ channelId: "C0000000003", day: "2026-12-07", bullets: ["One."] });
    expect(await site.deleteSummaries(ADMIN, "C0000000003", "2026-12-07")).toEqual({ removed: 1 });
    expect(seen[1]?.body).toEqual({ adminSlackId: ADMIN, channelId: "C0000000003", day: "2026-12-07" });
    expect(await site.deleteSummaries(ADMIN, "C0000000003")).toEqual({ removed: 4 });
    expect(seen[2]?.body).toEqual({ adminSlackId: ADMIN, channelId: "C0000000003" });
  });

  test("a summary delete refused by the platform is forbidden, and an empty platform list is admin_list_not_configured", async () => {
    expect(await codeOf(client([{ status: 403, body: { error: "forbidden" } }]).site.deleteSummaries(ADMIN, "C0000000003"))).toBe("forbidden");
    expect(await codeOf(client([{ status: 503, body: { error: "admin_list_not_configured" } }]).site.deleteSummaries(ADMIN, "C0000000003"))).toBe("admin_list_not_configured");
  });
});
