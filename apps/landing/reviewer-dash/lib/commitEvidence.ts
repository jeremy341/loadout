// What the desk adds to a commit list: the size of each commit, and for a real ship the Hackatime time tracked since the commit
// before it. Server only. Either read failing leaves the list as it was, without the column.
import { db } from "@/lib/platform/db";
import { attachTrackedTime } from "@/lib/platform/hackatime/file-time";
import { loadProjectSpans } from "@/lib/platform/hackatime/review-evidence";
import { attachCommitStats, type CommitResult } from "./commits";
import { isRealReviewId } from "./reviewerSamples";

export async function attachCommitEvidence(result: CommitResult, projectSeq: number): Promise<CommitResult> {
  // A sample ship's commits are fixtures: nothing is read for them.
  if (!isRealReviewId(projectSeq) || result.commits.length === 0) return result;
  await attachCommitStats(result);
  try {
    const project = await db().project.findUnique({
      where: { seq: projectSeq },
      select: { id: true, ownerId: true, collaborators: { where: { status: "accepted" }, select: { personId: true } } },
    });
    if (!project) return result;
    const read = await loadProjectSpans(project.id, [project.ownerId, ...project.collaborators.map((c) => c.personId)]);
    if (read) attachTrackedTime(result.commits, read.spans, read.knownFrom);
  } catch {
    // Tracked time is extra evidence; the commits are still worth showing without it.
  }
  return result;
}
