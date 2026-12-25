import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realTickets from "@/reviewer-dash/lib/tickets";
import * as realTicketActor from "@/reviewer-dash/lib/ticketActor";
import * as realTicketsApi from "@/reviewer-dash/lib/ticketsApi";

const real = { actor: { ...realTicketActor } };

// The role check is stood in for; what is under test is what the reply route saves.
let saved: string[] = [];
mock.module("@/reviewer-dash/lib/ticketsApi", () => ({
  ...realTicketsApi,
  guardedRoute: (_name: string, _requirement: string, handler: (access: unknown, request: Request, context: unknown) => Promise<Response>) =>
    async (request: Request, context: unknown) => handler({ session: { slackId: "U1", name: "Helper" } }, request, context),
}));
mock.module("@/reviewer-dash/lib/ticketActor", () => ({ ticketActorId: async () => "U1" }));
mock.module("@/reviewer-dash/lib/tickets", () => ({
  ...realTickets,
  ticketReply: async (_ts: string, text: string) => {
    saved.push(text);
    return { saved: true };
  },
}));

const { POST: reply } = await import("./[ts]/reply/route");

afterAll(() => {
  mock.module("@/reviewer-dash/lib/ticketsApi", () => realTicketsApi);
  mock.module("@/reviewer-dash/lib/tickets", () => realTickets);
  mock.module("@/reviewer-dash/lib/ticketActor", () => real.actor);
  mock.restore();
});

const context = { params: Promise.resolve({ ts: "1794759095.100006" }) };
const send = (text: string) =>
  reply(
    new Request("https://review.example/api/tickets/1794759095.100006/reply", {
      method: "POST",
      headers: { origin: "https://review.example", "content-type": "application/json" },
      body: JSON.stringify({ text }),
    }),
    context,
  );

describe("the length of a dashboard reply", () => {
  beforeEach(() => {
    saved = [];
  });

  test("a reply of 4,000 characters is saved whole", async () => {
    const text = "a".repeat(4000);
    expect((await send(`  ${text}  `)).status).toBe(200);
    expect(saved).toEqual([text]);
  });

  test("a longer one is refused with the limit, and nothing is saved", async () => {
    const response = await send("a".repeat(4001));
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: string }).error).toBe("A reply can be 4,000 characters at most. Shorten it and send it again.");
    expect(saved).toEqual([]);
  });
});
