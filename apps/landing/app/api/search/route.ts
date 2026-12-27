import { databaseConfigured } from "@/lib/platform/db";
import { parseDeskFilters } from "@/lib/platform/fulfilment-desk";
import { listDeskRows } from "@/lib/platform/fulfilment-desk-data";
import { reviewApi } from "@/reviewer-dash/lib/apiGuard";
import { can } from "@/reviewer-dash/lib/guard";
import { canReadReviewEvidence } from "@/reviewer-dash/lib/reviewAccess";
import { lockedForViewer } from "@/reviewer-dash/lib/reviewAssignment";
import { reviewerSamplesOn } from "@/reviewer-dash/lib/sample/availability";
import { PROJECTS, USERS } from "@/reviewer-dash/lib/sample/index";
import { listLiveAccounts, searchMakers, searchShipsByOwner, type SearchShip } from "@/reviewer-dash/lib/sample/people-live";
import { builderSummary, projectSearchHits } from "@/reviewer-dash/lib/sample/search-hits";

// Search reads the live records and applies the viewer's role, queue and reservation rules before a row leaves the route.
// Owners find builders and ships (by title, number or builder). Reviewers find ships by title or number, reviewed ones included.
// A local or preview server also searches its sample records, so what the desk lists can be found. Whoever works the order queue also
// finds orders, through the order list's own search, so the same rules decide what a term may match.
export const GET = reviewApi("api.search", "staff", async (access, request) => {
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().toLowerCase().slice(0, 100);
  if (q.length < 2) return Response.json({ players: [], projects: [], orders: [] });

  const owner = can(access, "owner");
  const samples = reviewerSamplesOn();
  const people = owner ? await listLiveAccounts(q) : [];
  const projectsByOwner: Map<string, SearchShip[]> = can(access, "reviewer") ? new Map(await searchShipsByOwner()) : new Map();
  const makers = new Map(await searchMakers([...projectsByOwner.keys()]));
  if (samples) {
    const users = USERS();
    for (const user of users) makers.set(user.id, { handle: user.slack_id ?? "", name: user.display_name });
    if (can(access, "reviewer")) {
      for (const project of PROJECTS) {
        if (project.status === "draft") continue;
        projectsByOwner.set(project.user_id, [...(projectsByOwner.get(project.user_id) ?? []), project]);
      }
    }
    if (owner) people.push(...users.filter((user) => `${user.display_name} ${user.slack_id ?? ""}`.toLowerCase().includes(q)));
  }
  const orders = can(access, "fulfiller") && databaseConfigured()
    ? (await listDeskRows(parseDeskFilters({ q: q.replace(/^#/, ""), stage: "all" }, owner), { personId: access.session.personId, isOwner: owner })).rows
    : [];
  return Response.json({
    orders: orders.slice(0, 6).map((order) => ({ href: `/fulfillment/${order.ref}`, label: order.label, sub: `${order.item} · ${order.stageLabel}` })),
    players: people
      .slice(0, 6)
      .map((user) => ({ id: user.id, label: user.display_name, sub: builderSummary(user.slack_id ?? "", projectsByOwner.get(user.id) ?? []) })),
    projects: projectSearchHits(
      projectsByOwner,
      q,
      // The review page's rules: the viewer's queue and stage, and a first-pass ship reserved for another reviewer stays out
      // unless the viewer may open the full queue (the same filter as the queue's openable rows).
      (project) => canReadReviewEvidence(access, project) && !lockedForViewer(project, access.session.slackId, access.canOpenFullQueue, Date.now()),
      { makers, byMaker: owner, limit: owner ? 10 : 8 },
    ),
  });
});
