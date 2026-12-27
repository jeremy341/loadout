import { NextResponse } from "next/server";
import { guardedRoute } from "@/reviewer-dash/lib/ticketsApi";
import { findTicket, isMissingThread, isValidTicketTs, ticketThread } from "@/reviewer-dash/lib/tickets";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ ts: string }> };

export const GET = guardedRoute<Ctx>("api.tickets.thread", "helper", async (_access, _req, { params }) => {
  const { ts } = await params;
  if (!isValidTicketTs(ts)) return NextResponse.json({ error: "invalid ticket id" }, { status: 400 });
  try {
    const [messages, ticket] = await Promise.all([ticketThread(ts), findTicket(ts)]);
    // The ticket comes with its thread, so a link to one outside the listed page or tab still shows it.
    return NextResponse.json({ messages, ticket });
  } catch (e) {
    if (isMissingThread(e)) return NextResponse.json({ error: "thread_not_found" }, { status: 404 });
    // Keep upstream details (URLs, tokens or stack text) out of the response.
    return NextResponse.json({ error: "Could not load the thread. Try again shortly." }, { status: 502 });
  }
});
