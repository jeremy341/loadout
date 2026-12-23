import { NextResponse } from "next/server";
import { guardedRoute } from "@/reviewer-dash/lib/ticketsApi";
import { ticketActorId } from "@/reviewer-dash/lib/ticketActor";
import { sameOrigin } from "@/lib/platform/same-origin";
import { isValidTicketTs, resolveTicketFromDash } from "@/reviewer-dash/lib/tickets";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ ts: string }> };

// Resolves a sample ticket in the in-memory store. Nothing is posted anywhere.
// The origin is checked after the role, so a caller with no role still gets the plain 404 and learns nothing about the route.
export const POST = guardedRoute<Ctx>("api.tickets.resolve", "helper", async (access, req, { params }) => {
  if (!sameOrigin(req)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { ts } = await params;
  if (!isValidTicketTs(ts)) return NextResponse.json({ error: "invalid ticket id" }, { status: 400 });
  const result = await resolveTicketFromDash(ts, { slackId: await ticketActorId(access.session), username: access.session.name });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 502 });
  return NextResponse.json({ ok: true, alreadyClosed: result.alreadyClosed ?? false, notice: result.notice ?? null });
});
