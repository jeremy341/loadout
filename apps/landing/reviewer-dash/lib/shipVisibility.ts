// Who may see a ship's review page. Pure (no Next, no DB): the route's layout and page both use it, so they cannot disagree.
import type { ReviewQueueScope } from "./roles";

export type ShipVisibility = "open" | "missing" | "passed_on";

// Where a first-pass reviewer lands when the ship they passed has moved on. Carries a code only, nothing about the ship.
export const PASSED_ON_HREF = "/review?error=passed_on";

// "missing" covers both a ship that does not exist and one this viewer may not open, so neither can be told from the other.
// "passed_on" is only for the viewer's own first pass, so it tells them nothing they did not do themselves. It opens nothing.
export function shipVisibility(
  viewer: { reviewQueues: ReviewQueueScope; canFraudReview: boolean },
  ship: { kind: string | null | undefined; status: string; passedByViewer: boolean } | null,
): ShipVisibility {
  if (!ship) return "missing";
  if (viewer.reviewQueues !== "both" && ship.kind !== viewer.reviewQueues) return "missing";
  if ((ship.status === "second_review" || ship.status === "fraud_review") && !viewer.canFraudReview)
    return ship.passedByViewer ? "passed_on" : "missing";
  return "open";
}
