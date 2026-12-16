import Image from "next/image";
import Link from "next/link";
import { SubmissionStamp } from "@/components/effects/stamp/SubmissionStamp";
import { Button } from "@/components/ui/Button";
import { reviewQueueHref } from "@/lib/platform/nav";
import { NOT_SUBMITTABLE_STATUSES, phaseOf, STATUS } from "@/lib/platform/project-status";
import { shipChecksLine } from "@/lib/platform/project-tabs";
import "./ship.css";

const LINE: Record<string, string> = {
  submitted: "Submitted. Nobody has picked it up yet.",
  "in-review": "A reviewer is looking at your ship.",
  "fraud-review": STATUS["fraud-review"].line,
  "second-pass": "Second pass: a reviewer is checking it.",
  approved: "Approved.",
  banned: "This project was banned. Ask support.",
  "needs-changes": "A reviewer asked for changes.",
};

// The Ship tab on the project page: where the project stands and one way into the ship page, where the checklist and the submission
// live (brief .ulpi/design/focus-and-sign-in.md). It decides nothing; the ship page and the server check every rule.
export function ShipTabEntry({
  projectId,
  status,
  checksLeft,
  seq,
  hardware,
  primary = true,
}: Readonly<{ projectId: string; status: string; checksLeft: number; seq: number; hardware: boolean; primary?: boolean }>) {
  const submittable = !NOT_SUBMITTABLE_STATUSES.includes(status);
  const line = shipChecksLine(checksLeft);
  return (
    <section className="pf-ship-entry" aria-labelledby="requirements-heading" id="ship">
      <h2 id="requirements-heading" className="pf-sr">Ship</h2>
      {/* The figure and the tick only repeat the line beside them, so both are hidden from screen readers. */}
      {submittable && checksLeft > 0 ? (
        <span className="pf-ship-mark pf-z-figure" aria-hidden="true">{checksLeft}</span>
      ) : submittable || status === "approved" ? (
        <span className="pf-ship-mark" aria-hidden="true">
          <Image className="pf-z-icon" data-size="lg" src="/loadout/sprites/check.png" alt="" width={32} height={32} unoptimized />
        </span>
      ) : status === "submitted" ? (
        <SubmissionStamp arrivalProjectId={projectId} />
      ) : null}
      <div className="pf-ship-entry-main">
        <p data-testid="ship-entry-line">{LINE[status] ?? "Not shipped yet."} {submittable ? (line ?? "Every check is done.") : null}</p>
        <div className="pf-ship-entry-actions">
          <Button variant={primary ? "primary" : undefined} href={`/dashboard/projects/${projectId}/ship`}>
            {submittable ? "Review and submit" : "View ship status"}
          </Button>
          {phaseOf(status) === "waiting" ? (
            <Link className="pf-meta-link" href={reviewQueueHref(seq, hardware)}>View in Review Queue</Link>
          ) : null}
        </div>
      </div>
    </section>
  );
}
