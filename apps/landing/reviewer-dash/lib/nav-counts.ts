import { countPendingByKind, countReviewTabs } from "@/reviewer-dash/lib/db";
import { waitingItems, type WaitingReaders } from "@/reviewer-dash/lib/waiting";
import type { AdminAccess } from "@/reviewer-dash/lib/roles";

type NavCounts = { counts: Record<string, number>; labels: Record<string, string> };

// Badge counts in the top bar.
// Reports, proposed bans, tickets and form submissions come from lib/waiting.ts, which reads each only for a role
// that can open it; counts that share a hub are added on the hub's link. The review count is the viewer's own queue (a hardware-only reviewer is never shown the software count). A viewer who can open both
// queues gets the two added together, and the label says so: the queue page lists one queue at a time, so a bare "39" would read as
// a contradiction beside its "29".
async function navCounts(access: AdminAccess, readers?: WaitingReaders): Promise<NavCounts> {
  const counts: Record<string, number> = {};
  const labels: Record<string, string> = {};
  if (access.isOwner || access.isReviewer) {
    if (access.reviewQueues === "both") {
      const by = await countPendingByKind();
      counts["/review"] = by.software + by.hardware;
      labels["/review"] = `${counts["/review"]} ships waiting for first review: ${by.software} software and ${by.hardware} hardware`;
    } else {
      counts["/review"] = (await countReviewTabs(access.reviewQueues)).pending;
      labels["/review"] = `${counts["/review"]} ${access.reviewQueues} ships waiting for first review`;
    }
  }
  const parts: Record<string, string[]> = {};
  for (const item of await waitingItems(access, readers, true)) {
    if (item.count === 0) continue;
    counts[item.navHref] = (counts[item.navHref] ?? 0) + item.count;
    (parts[item.navHref] ??= []).push(item.text);
  }
  for (const [href, words] of Object.entries(parts)) labels[href] = words.join(" and ");
  return { counts, labels };
}

export async function navCountsSafe(access: AdminAccess, readers?: WaitingReaders): Promise<NavCounts> {
  // A failed count must never take the dashboard down. It also must not stream the layout: a page that then calls notFound() or
  // redirect() has to set the real HTTP status, not a 200 with a meta refresh. So counts are awaited before any markup is sent.
  try {
    return await navCounts(access, readers);
  } catch (error) {
    // The name only: a database message can quote ids and row values.
    console.error("[reviewer] nav counts failed:", error instanceof Error ? error.name : typeof error);
    return { counts: {}, labels: {} };
  }
}
