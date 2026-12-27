import { NextResponse } from "next/server";
import { guardedRoute } from "@/reviewer-dash/lib/ticketsApi";
import { pageTickets } from "@/reviewer-dash/lib/tickets";

export const dynamic = "force-dynamic";

// One page of the tickets list for the Tickets page.
export const GET = guardedRoute("api.tickets.list", "helper", async (_access, req) => {
  const { searchParams } = new URL(req.url);
  const statusParam = searchParams.get("status");
  const status = statusParam === "closed" || statusParam === "all" ? statusParam : "open";
  const { rows, page, pages, per, total } = await pageTickets(status, searchParams.get("search") ?? "", searchParams.get("page") ?? undefined);
  return NextResponse.json({ tickets: rows, page, pages, per, total });
});
