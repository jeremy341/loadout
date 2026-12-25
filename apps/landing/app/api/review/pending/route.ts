import { reviewApi } from "@/reviewer-dash/lib/apiGuard";
import { countPendingReviews } from "@/reviewer-dash/lib/db";

// Polled every few seconds by the queue's Live mark (reviewer-dash/app/_components/LiveReview.tsx) for the number of pending
// reviews. It reads and changes nothing, so an allowed call writes no audit row.
export const GET = reviewApi("api.review.pending", "reviewer", async (access) =>
  Response.json({ count: await countPendingReviews({
    kind: access.reviewQueues === "both" ? undefined : access.reviewQueues,
  }) }, { headers: { "Cache-Control": "no-store" } }),
  { auditAllowed: false },
);
