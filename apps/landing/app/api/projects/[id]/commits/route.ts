import { notFoundJson, reviewApi } from "@/reviewer-dash/lib/apiGuard";
import { attachCommitEvidence } from "@/reviewer-dash/lib/commitEvidence";
import { fetchCommits } from "@/reviewer-dash/lib/commits";
import { getProject } from "@/reviewer-dash/lib/db";
import { canReadReviewEvidence } from "@/reviewer-dash/lib/reviewAccess";

// "Load more commits": the next page from GitHub for a real ship. The sample commits all arrive on the first page. A ship of the other queue answers 404.
export const GET = reviewApi<{ params: Promise<{ id: string }> }>("api.projects.commits", "reviewer", async (access, request, { params }) => {
  const data = await getProject(Number((await params).id));
  if (!data || !canReadReviewEvidence(access, data.project)) return notFoundJson();
  const page = Math.min(Math.max(Number(new URL(request.url).searchParams.get("page")) || 1, 1), 50);
  return Response.json(await attachCommitEvidence(await fetchCommits(data.project.repo_url, undefined, { page }), data.project.id));
});
