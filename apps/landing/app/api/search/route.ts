import { reviewApi } from "@/reviewer-dash/lib/apiGuard";
import { can } from "@/reviewer-dash/lib/guard";
import { canReadReviewEvidence } from "@/reviewer-dash/lib/reviewAccess";
import { listLiveAccounts, searchShipsByOwner, type SearchShip } from "@/reviewer-dash/lib/sample/people-live";
import { projectSearchHits } from "@/reviewer-dash/lib/sample/search-hits";

// Search reads only records that already come from the live database adapters. Role and queue visibility are checked before a row leaves the route.
export const GET = reviewApi("api.search", "staff", async (access, request) => {
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().toLowerCase().slice(0, 100);
  if (q.length < 2) return Response.json({ players: [], projects: [] });

  const people = can(access, "owner") ? await listLiveAccounts(q) : [];
  const projectsByOwner: Map<string, SearchShip[]> = can(access, "reviewer") ? await searchShipsByOwner() : new Map();
  return Response.json({
    players: people
      .slice(0, 6)
      .map((user) => ({ id: user.id, label: user.display_name, sub: user.slack_id ?? "" })),
    projects: projectSearchHits(projectsByOwner, q, (project) => canReadReviewEvidence(access, project)),
  });
});
