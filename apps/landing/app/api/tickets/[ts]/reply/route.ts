import { NextResponse } from "next/server";
import { guardedRoute } from "@/reviewer-dash/lib/ticketsApi";
import { ticketActorId } from "@/reviewer-dash/lib/ticketActor";
import { TICKET_TEXT_MAX } from "@/lib/platform/bot/tickets";
import { sameOrigin } from "@/lib/platform/same-origin";
import { isValidTicketTs, ticketReply } from "@/reviewer-dash/lib/tickets";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ ts: string }> };

// Adds a reply to a sample ticket's thread in the in-memory store. Nothing is posted anywhere.
// The origin is checked after the role, so a caller with no role still gets the plain 404 and learns nothing about the route.
export const POST = guardedRoute<Ctx>("api.tickets.reply", "helper", async (access, req, { params }) => {
  if (!sameOrigin(req)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { ts } = await params;
  if (!isValidTicketTs(ts)) return NextResponse.json({ error: "invalid ticket id" }, { status: 400 });
  const body = (await req.json().catch(() => ({}))) as { text?: string };
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text) return NextResponse.json({ error: "Text is required" }, { status: 400 });
  // Refused rather than cut: the helper would not know that the end of the reply never arrived.
  if (text.length > TICKET_TEXT_MAX) {
    return NextResponse.json({ error: `A reply can be ${TICKET_TEXT_MAX.toLocaleString("en-US")} characters at most. Shorten it and send it again.` }, { status: 400 });
  }
  try {
    const reply = await ticketReply(ts, text, { slackId: await ticketActorId(access.session), username: access.session.name });
    return NextResponse.json({ ok: true, saved: reply.saved, notice: reply.notice });
  } catch {
    // An upstream error can contain internal addresses or tokens. Never echo it to the browser.
    return NextResponse.json({ error: "Could not post the reply. Try again shortly." }, { status: 502 });
  }
});
