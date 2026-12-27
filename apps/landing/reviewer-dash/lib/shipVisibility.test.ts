import { describe, expect, test } from "bun:test";

import { PASSED_ON_HREF, shipVisibility } from "./shipVisibility";
import { reviewErrorCopy } from "./reviewError";

const reviewer = { reviewQueues: "both" as const, canFraudReview: false };
const ship = (status: string, passedByViewer = false, kind = "software") => ({ kind, status, passedByViewer });

describe("who may see a ship's review page", () => {
  test("a ship that does not exist is missing", () => {
    expect(shipVisibility(reviewer, null)).toBe("missing");
  });

  test("a later stage is missing for a reviewer who did not pass it", () => {
    for (const status of ["second_review", "fraud_review"]) expect(shipVisibility(reviewer, ship(status))).toBe("missing");
  });

  test("the first-pass reviewer goes back to the queue, and is never let in", () => {
    for (const status of ["second_review", "fraud_review"]) expect(shipVisibility(reviewer, ship(status, true))).toBe("passed_on");
    expect(shipVisibility({ ...reviewer, reviewQueues: "hardware" }, ship("fraud_review", true))).toBe("missing");
  });

  test("final reviewers and open stages are unchanged", () => {
    expect(shipVisibility({ ...reviewer, canFraudReview: true }, ship("second_review"))).toBe("open");
    for (const status of ["shipped", "needs_changes", "approved"]) expect(shipVisibility(reviewer, ship(status))).toBe("open");
  });

  test("the queue explains the redirect without naming the ship", () => {
    const code = new URL(PASSED_ON_HREF, "https://desk.invalid").searchParams.get("error")!;
    expect(reviewErrorCopy(code)).toContain("first pass");
  });
});
