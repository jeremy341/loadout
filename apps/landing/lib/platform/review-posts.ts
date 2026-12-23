// The review channel post for a project approved for good. Only the outcome is posted: the project's title, the word "Approved" and the
// link to its public page. Never the reviewer, the feedback, the audit note, the hours or the Ore. Rejections, needs-changes and fraud
// outcomes post nothing, and a first-pass approval posts nothing either (it is parked until the fraud score clears it).
// Banned builders are skipped, as the public page skips them.
//
// API:
//   announcesVerdict(kind, plan) -> boolean                 true only for a final approval that is not an overturned ban proposal
//   verdictPostConfig(env?) -> { channelId } | null         LOADOUT_REVIEW_VERDICT_POSTS is exactly "on" and LOADOUT_REVIEW_CHANNEL_ID is a channel's Slack id
//   announceApproval(ship, decidedAt, env?) -> Promise<void>  queues the post; never throws, so a failed queue never fails the review
import { verdictPost, channelPostKind } from "./bot/channel-posts";
import { enqueueChannelPost } from "./bot/outbox-data";
import { db } from "./db";
import type { VerdictKind } from "./review-decisions";
import { tellOwnersPostFailed } from "./verdict-alerts";

const CHANNEL = /^[CG][A-Z0-9]{8,20}$/;

export function announcesVerdict(kind: VerdictKind, plan: { final: boolean; reroute: boolean }): boolean {
  return kind === "approve" && plan.final && !plan.reroute;
}

export function verdictPostConfig(env: Record<string, string | undefined> = process.env): { channelId: string } | null {
  if (env.LOADOUT_REVIEW_VERDICT_POSTS !== "on") return null;
  const channelId = (env.LOADOUT_REVIEW_CHANNEL_ID ?? "").trim();
  return CHANNEL.test(channelId) ? { channelId } : null;
}

async function ownerIsBanned(ownerId: string): Promise<boolean> {
  const owner = await db().person.findUnique({ where: { id: ownerId }, select: { bannedAt: true } });
  return !owner || owner.bannedAt !== null;
}

function failure(shipId: string, decidedAt: Date, code: string) {
  return { key: `${shipId}:${decidedAt.getTime()}`, code, href: `/dashboard/explore/${encodeURIComponent(shipId)}` };
}

export async function announceApproval(
  ship: { id: string; title: string; ownerId: string },
  decidedAt: Date,
  env: Record<string, string | undefined> = process.env,
): Promise<void> {
  const config = verdictPostConfig(env);
  if (!config) return;
  try {
    if (await ownerIsBanned(ship.ownerId)) return;
    const post = verdictPost(ship.title, ship.id);
    const queued = await enqueueChannelPost({
      topic: "review-verdict",
      channelId: config.channelId,
      text: post.text,
      href: post.href,
      dedupeKey: `${channelPostKind("review-verdict")}:${ship.id}:${decidedAt.getTime()}`,
    });
    if (!queued.ok) {
      console.warn("review.verdict_post_not_queued");
      await tellOwnersPostFailed(failure(ship.id, decidedAt, "not_queued"));
    }
  } catch {
    console.warn("review.verdict_post_failed");
    await tellOwnersPostFailed(failure(ship.id, decidedAt, "not_queued"));
  }
}
