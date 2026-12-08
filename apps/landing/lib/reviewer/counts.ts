import { REVIEW_SHIPS, tabCounts } from "../platform/review";
import { queueAllows, type ReviewerAccess } from "./access";
import { FULFILMENT_ORDERS, TICKETS } from "./fulfilment";
import { reportCounts } from "./moderation";
import { reviewerSamplesOn } from "@/reviewer-dash/lib/sample/availability";

// The legacy count module has no database readers. Production hides these badges; the reviewer shell has its own live queue count.
function safe(read: () => number): number {
  try {
    const value = read();
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  } catch {
    return 0;
  }
}

export function navCounts(access: ReviewerAccess): Record<string, number> {
  if (!reviewerSamplesOn()) return {};
  const reviewer = access.isOwner || access.isReviewer;
  return {
    "/review": reviewer ? safe(() => tabCounts(REVIEW_SHIPS.filter((ship) => queueAllows(access.reviewQueues, ship.kind))).pending) : 0,
    "/reports": access.isOwner ? safe(() => reportCounts().open) : 0,
    "/tickets": access.isHelper ? safe(() => TICKETS.filter((ticket) => (ticket.status as string) === "open").length) : 0,
    "/fulfilment": access.isFulfiller ? safe(() => FULFILMENT_ORDERS.filter((order) => (order.status as string) === "new").length) : 0,
  };
}
