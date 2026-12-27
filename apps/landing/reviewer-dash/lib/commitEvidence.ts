// What the desk adds to a commit list: the size of each commit, and for a real ship the Hackatime time tracked since the commit
// before it. Server only. A commit with no tracked time says why, so the column never just goes missing: 0 is kept for a window that
// was read and had nothing in it.
import { db } from "@/lib/platform/db";
import { attachTrackedTime } from "@/lib/platform/hackatime/file-time";
import { frozenAt } from "@/lib/platform/hackatime/freeze";
import { isLocked } from "@/lib/platform/ship";
import { loadProjectSpans, reviewDetailState } from "@/lib/platform/hackatime/review-evidence";
import { attachCommitStats, type CommitResult } from "./commits";
import { isRealReviewId } from "./reviewerSamples";

/** Marks the commits that came after the ship was submitted. An open ship (draft, sent back) has none. */
export function markAfterSubmit(result: CommitResult, ship: { status: string; submittedAt: Date | null }): void {
  if (!ship.submittedAt || !isLocked(ship.status)) return;
  const at = ship.submittedAt.getTime();
  for (const commit of result.commits) if (Date.parse(commit.committedAt || commit.date) > at) commit.afterSubmit = true;
}

function noteUntracked(result: CommitResult, reason: string): CommitResult {
  for (const commit of result.commits) if (commit.tracked === undefined) commit.trackedNote = reason;
  return result;
}

// After a good read, the commits still without time are the ones whose window could not be measured.
function noteUnmeasured(result: CommitResult, knownFrom: number): void {
  const dated = result.commits.filter((commit) => commit.date).sort((a, b) => a.date.localeCompare(b.date));
  result.commits.forEach((commit) => {
    if (commit.tracked !== undefined) return;
    if (commit.afterSubmit) {
      commit.trackedNote = "not counted";
      return;
    }
    const at = dated.indexOf(commit);
    if (at < 0) commit.trackedNote = "commit has no date";
    else if (at === 0) commit.trackedNote = result.hasMore ? "previous commit not loaded" : "first commit";
    else if (Date.parse(dated[at - 1]!.date) / 1000 < knownFrom) commit.trackedNote = "too old to read";
    else commit.trackedNote = "same time as previous";
  });
}

// Why the spans of a project could not be read: nothing mapped, a teammate without Hackatime, or a read that failed.
async function unreadReason(projectId: string, personIds: readonly string[]): Promise<string> {
  if (reviewDetailState() === "not-connected") return "Hackatime not connected";
  const mapped = await db().hackatimeProject.findMany({ where: { projectId, personId: { in: [...personIds] } }, select: { personId: true } });
  if (mapped.length === 0) return "no tracked time";
  return new Set(mapped.map((row) => row.personId)).size < new Set(personIds).size ? "teammate not linked" : "couldn't read";
}

export async function attachCommitEvidence(result: CommitResult, projectSeq: number): Promise<CommitResult> {
  // A sample ship's commits are fixtures: nothing is read for them.
  if (!isRealReviewId(projectSeq)) return noteUntracked(result, "sample ship");
  if (result.commits.length === 0) return result;
  await attachCommitStats(result);
  try {
    const project = await db().project.findUnique({
      where: { seq: projectSeq },
      select: { id: true, ownerId: true, status: true, submittedAt: true, hoursFrozenAt: true, collaborators: { where: { status: "accepted" }, select: { personId: true } } },
    });
    if (!project) return noteUntracked(result, "couldn't read");
    markAfterSubmit(result, project);
    const personIds = [project.ownerId, ...project.collaborators.map((c) => c.personId)];
    const read = await loadProjectSpans(project.id, personIds, {}, new Date(), frozenAt(project));
    if (!read) return noteUntracked(result, await unreadReason(project.id, personIds));
    // Tracked time stops at the submit, so a later commit gets no figure rather than a false zero.
    attachTrackedTime(result.commits.filter((commit) => !commit.afterSubmit), read.spans, read.knownFrom);
    noteUnmeasured(result, read.knownFrom);
  } catch {
    // Tracked time is extra evidence; the commits are still worth showing without it, with the reason.
    noteUntracked(result, "couldn't read");
  }
  return result;
}
