// The review page's existence and visibility check, read on its own so app/(reviewer)/reviewer/review/[id]/layout.tsx can
// answer before the page's loading state starts to stream (a status cannot change once streaming has begun).
import { db } from "@/lib/platform/db";
import { DESK_LISTED_WHERE } from "@/lib/platform/review-data";
import { kindOfTrack } from "@/lib/platform/review-decisions";
import { getProject } from "./db";
import { isRealId, reviewStatusOf } from "./real";
import { slackIdFromActorName } from "./reviewAccess";
import type { AdminAccess } from "./roles";
import { shipVisibility, type ShipVisibility } from "./shipVisibility";

// The largest Project.seq the column can hold.
const MAX_SEQ = 2_147_483_647;

export async function shipPageGate(access: AdminAccess, id: number): Promise<ShipVisibility> {
  if (!Number.isInteger(id) || id > MAX_SEQ) return "missing";
  if (!isRealId(id)) {
    const project = (await getProject(id))?.project;
    return shipVisibility(access, project ? { ...project, passedByViewer: slackIdFromActorName(project.first_pass_by) === access.session.slackId } : null);
  }
  // One row, and only the ships the desk lists, which are the ones the page can open.
  const row = await db().project.findFirst({
    where: { seq: id, ...DESK_LISTED_WHERE },
    select: { status: true, track: true, firstPassBy: true, proposedBanBy: true },
  });
  if (!row) return "missing";
  const passer = row.status === "second-pass" && row.proposedBanBy ? row.proposedBanBy : row.firstPassBy;
  return shipVisibility(access, { kind: kindOfTrack(row.track), status: reviewStatusOf(row.status), passedByViewer: passer === access.session.personId });
}
