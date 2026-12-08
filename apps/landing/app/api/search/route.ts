import { reviewApi } from "@/reviewer-dash/lib/apiGuard";
import { can } from "@/reviewer-dash/lib/guard";
import { canReadReviewEvidence } from "@/reviewer-dash/lib/reviewAccess";
import { listLiveAccounts, liveProjectsByOwner } from "@/reviewer-dash/lib/sample/people-live";
import type { ProjectRow } from "@/reviewer-dash/lib/db";

// Search reads only records that already come from the live database adapters. Role and queue visibility are checked before a row leaves the route.
export const GET = reviewApi("api.search", "staff", async (access, request) => {
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().toLowerCase().slice(0, 100);
  if (q.length < 2) return Response.json({ players: [], projects: [] });

  const people = can(access, "owner") ? await listLiveAccounts(q) : [];
  const projectsByOwner: Map<string, ProjectRow[]> = can(access, "reviewer") ? await liveProjectsByOwner() : new Map();
  const projects = [...projectsByOwner.values()].flat();
  return Response.json({
    players: people
      .slice(0, 6)
      .map((user) => ({ id: user.id, label: user.display_name, sub: user.slack_id ?? "" })),
    projects: projects
      .filter((project) => (project.name.toLowerCase().includes(q) || String(project.id).includes(q)) && canReadReviewEvidence(access, project))
      .slice(0, 6)
      .map((project) => ({ id: project.id, label: project.name, sub: `#${project.id}` })),
  });
});
