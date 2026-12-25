import { reviewApi } from "@/reviewer-dash/lib/apiGuard";
import { can } from "@/reviewer-dash/lib/guard";
import { canReadReviewEvidence } from "@/reviewer-dash/lib/reviewAccess";
import { lockedForViewer } from "@/reviewer-dash/lib/reviewAssignment";
import { listLiveAccounts, searchShipsByOwner, type SearchShip } from "@/reviewer-dash/lib/sample/people-live";
import { projectSearchHits } from "@/reviewer-dash/lib/sample/search-hits";

// Search reads only records that already come from the live database adapters. Role, queue and reservation visibility are checked before
// a row leaves the route.
export const GET = reviewApi("api.search", "staff", async (access, request) => {
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().toLowerCase().slice(0, 100);
  if (q.length < 2) return Response.json({ players: [], projects: [] });

  const people = can(access, "owner") ? await listLiveAccounts(q) : [];
  const projectsByOwner: Map<string, SearchShip[]> = can(access, "reviewer") ? await searchShipsByOwner() : new Map();
  return Response.json({
    players: people
      .slice(0, 6)
      .map((user) => ({ id: user.id, label: user.display_name, sub: user.slack_id ?? "" })),
    projects: projectSearchHits(
      projectsByOwner,
      q,
      // The review page's rules: the viewer's queue and stage, and a first-pass ship reserved for another reviewer stays out
      // unless the viewer may open the full queue (the same filter as the queue's openable rows).
      (project) => canReadReviewEvidence(access, project) && !lockedForViewer(project, access.session.slackId, access.canOpenFullQueue, Date.now()),
    ),
  });
});
