import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realTickets from "@/reviewer-dash/lib/tickets";
import * as realTicketActor from "@/reviewer-dash/lib/ticketActor";
import * as realTicketsApi from "@/reviewer-dash/lib/ticketsApi";

const real = { actor: { ...realTicketActor } };

// The role check is stood in for; what is under test is where each route puts the origin check relative to it.
let hasRole = true;
let writes = 0;
mock.module("@/reviewer-dash/lib/ticketsApi", () => ({
  ...realTicketsApi,
  guardedRoute: (_name: string, _requirement: string, handler: (access: unknown, request: Request, context: unknown) => Promise<Response>) =>
    async (request: Request, context: unknown) =>
      hasRole ? handler({ session: { slackId: "U1", name: "Helper" } }, request, context) : Response.json({ error: "not_found" }, { status: 404 }),
}));
mock.module("@/reviewer-dash/lib/ticketActor", () => ({ ticketActorId: async () => "U1" }));
mock.module("@/reviewer-dash/lib/tickets", () => ({
  ...realTickets,
  ticketReply: async () => {
    writes += 1;
    return { saved: false, notice: "" };
  },
  resolveTicketFromDash: async () => {
    writes += 1;
    return { ok: true };
  },
}));

const { POST: reply } = await import("./[ts]/reply/route");
const { POST: resolve } = await import("./[ts]/resolve/route");

afterAll(() => {
  mock.module("@/reviewer-dash/lib/ticketsApi", () => realTicketsApi);
  mock.module("@/reviewer-dash/lib/tickets", () => realTickets);
  mock.module("@/reviewer-dash/lib/ticketActor", () => real.actor);
  mock.restore();
});

const context = { params: Promise.resolve({ ts: "1794759095.100006" }) };
const send = (origin: string) =>
  new Request("https://review.example/api/tickets/1794759095.100006/action", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ text: "A reply" }),
  });
const paths = [
  ["reply", reply],
  ["resolve", resolve],
] as const;

describe("reviewer ticket mutations", () => {
  beforeEach(() => {
    hasRole = true;
    writes = 0;
  });

  for (const [name, handler] of paths) {
    test(`${name} refuses a cross-origin request from a signed-in helper and writes nothing`, async () => {
      const response = await handler(send("https://attacker.example"), context);
      expect(response.status).toBe(403);
      expect(writes).toBe(0);
    });

    test(`${name} accepts a same-origin request from a helper`, async () => {
      const response = await handler(send("https://review.example"), context);
      expect(response.status).toBe(200);
      expect(writes).toBe(1);
    });

    test(`${name} gives a caller with no role the plain 404, whatever the origin`, async () => {
      hasRole = false;
      for (const origin of ["https://attacker.example", "https://review.example"]) {
        expect((await handler(send(origin), context)).status).toBe(404);
      }
      expect(writes).toBe(0);
    });
  }
});
