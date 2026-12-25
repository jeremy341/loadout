// Which ship comes after this one. One rule for the redirect after a verdict and for the Next button and key on the review page,
// so both land on the same ship: the oldest-waiting ship in the viewer's queue that is not this one, not on hold, not their own,
// not claimed by someone else, and that they may open. When there is none, both go to the queue.
import type { QueueRowLike } from "./reviewAssignment";

export type NextRow = QueueRowLike & { hold_at?: string | null; own?: boolean; claimedBy?: string | null };

/** The first row of the queue (already in waiting order) that can be reviewed next. `openIds` is openableQueueIds of the same rows. */
export function pickNextShip(queue: readonly NextRow[], excludeId: number, openIds: ReadonlySet<number>): number | null {
  const next = queue.find((p) => Number(p.id) !== excludeId && !p.hold_at && !p.own && !p.claimedBy && openIds.has(Number(p.id)));
  return next ? Number(next.id) : null;
}

/** Where a verdict, and the Next button, send the reviewer: the next ship's page, or the queue they were in when there is none. */
export function nextReviewHref(next: number | null, from: "shipped" | "second_review" = "shipped", proposedBan = false): string {
  if (next) return `/review/${next}`;
  if (proposedBan) return "/review/proposed-bans";
  return from === "second_review" ? "/review/spot-check" : "/review";
}

export type NextViewer = {
  session: { slackId: string };
  canSecondPass: boolean;
  isOwner: boolean;
  canOpenFullQueue: boolean;
  reviewQueues: "software" | "hardware" | "both";
};

/** The options nextReviewId takes, built the same way for the action and the page. */
export function nextReviewArgs(access: NextViewer, by: string, excludeId: number, prefer: "shipped" | "second_review") {
  return {
    viewer: access.session.slackId,
    by,
    canSecondPass: access.canSecondPass,
    isSuper: access.isOwner,
    fullQueue: access.canOpenFullQueue,
    excludeId,
    prefer,
    reviewQueues: access.reviewQueues,
  };
}
