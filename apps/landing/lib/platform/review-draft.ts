// A reviewer's unsent verdict notes on a real ship. One per ship, as in Pixl; written only by whoever holds the claim, and read
// only for the stage and submission it was written on, so a first-pass draft never reaches the second pass or a resubmit.
import { db } from "./db";
import { authorizeShip, stageOf } from "./review-decisions";
import { loadDeskShip } from "./review-data";
import { requireAccess } from "./session";

export type ReviewDraftData = Record<string, string | number>;
export const DRAFT_LIMIT = 20_000;

/** Only flat text and numbers, within a size limit. */
export function cleanDraft(input: unknown): ReviewDraftData | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const entries = Object.entries(input).filter((entry): entry is [string, string | number] => typeof entry[1] === "string" || (typeof entry[1] === "number" && Number.isFinite(entry[1])));
  const draft = Object.fromEntries(entries);
  return JSON.stringify(draft).length <= DRAFT_LIMIT ? draft : null;
}

export async function saveDraftForShip(seq: number, input: unknown): Promise<void> {
  const viewer = await requireAccess("reviewer");
  const draft = cleanDraft(input);
  const ship = await loadDeskShip({ seq });
  if (!draft || !ship) throw new Error("The draft was not saved.");
  const actor = { id: viewer.id, isOwner: viewer.access.isOwner, isReviewer: viewer.access.isReviewer, canSecondPass: viewer.access.canSecondPass, reviewQueues: viewer.access.reviewQueues };
  const stage = stageOf(ship.facts);
  if ((stage !== "first-pass" && stage !== "second-pass") || ship.facts.claimedBy !== viewer.id || !authorizeShip(actor, ship.facts).ok) throw new Error("The draft was not saved.");
  const row = { byId: viewer.id, stage, submittedAt: ship.submittedAt, data: draft, at: new Date() };
  await db().reviewDraft.upsert({ where: { projectId: ship.id }, create: { projectId: ship.id, ...row }, update: row });
}

/** The stored draft of this ship, when it belongs to the stage and submission being reviewed now. */
export async function draftForShip(seq: number): Promise<{ draft: ReviewDraftData; by: string; at: string } | undefined> {
  const ship = await loadDeskShip({ seq });
  if (!ship) return undefined;
  const row = await db().reviewDraft.findUnique({ where: { projectId: ship.id } });
  if (!row || row.stage !== stageOf(ship.facts) || (row.submittedAt?.getTime() ?? 0) !== (ship.submittedAt?.getTime() ?? 0)) return undefined;
  const draft = cleanDraft(row.data);
  const author = await db().person.findUnique({ where: { id: row.byId }, select: { displayName: true } });
  return draft ? { draft, by: author?.displayName ?? "", at: row.at.toISOString() } : undefined;
}
