// The owner-granted self-review exception at run time (Pixl's self_review_exceptions). An unexpired person-wide grant lets its
// holder do the first pass on a ship they are on; review-decisions.ts ignores it from the second pass onwards. Grants are written
// by desk-extras.ts through records-data.ts, only by owners, and are audited.
import { db } from "./db";
import { SELF_REVIEW_STATUSES, type ReviewActor, type ShipFacts } from "./review-decisions";
import { ownerEmails } from "./session";

export const SELF_REVIEW_DEFAULT_DAYS = 7;
export const SELF_REVIEW_MAX_DAYS = 30;

export async function hasSelfReviewGrant(personId: string, now: Date = new Date()): Promise<boolean> {
  const row = await db().selfReviewException.findFirst({ where: { personId, projectId: null, expiresAt: { gt: now } }, select: { id: true } });
  return row !== null;
}

export const isOnShip = (personId: string, facts: Pick<ShipFacts, "ownerId" | "collaboratorIds" | "pendingInviteIds">): boolean =>
  facts.ownerId === personId || facts.collaboratorIds.includes(personId) || facts.pendingInviteIds.includes(personId);

// The actor a gate should see for this ship. The grant is only looked up when it could matter.
export async function actorFor(actor: ReviewActor, facts: ShipFacts, now: Date = new Date()): Promise<ReviewActor> {
  if (!isOnShip(actor.id, facts) || !(SELF_REVIEW_STATUSES as readonly string[]).includes(facts.status)) return actor;
  return (await hasSelfReviewGrant(actor.id, now)) ? { ...actor, selfReview: true } : actor;
}

// Who an owner can give one to: reviewers and owners who aren't banned or set to not review.
export async function listSelfReviewCandidates(): Promise<{ id: string; displayName: string }[]> {
  return db().person.findMany({
    where: {
      bannedAt: null,
      OR: [{ roles: { some: { role: "reviewer" } } }, { email: { in: ownerEmails() } }],
      NOT: { roles: { some: { role: "no_review" } } },
    },
    orderBy: [{ displayName: "asc" }, { id: "asc" }],
    select: { id: true, displayName: true },
  });
}

export type SelfReviewGrant = { id: string; name: string; grantedBy: string; reason: string; expiresAt: Date };

export async function listSelfReviewGrants(now: Date = new Date()): Promise<SelfReviewGrant[]> {
  const rows = await db().selfReviewException.findMany({
    where: { projectId: null, expiresAt: { gt: now } },
    orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
    select: { id: true, personId: true, grantedById: true, reason: true, expiresAt: true },
  });
  const people = await db().person.findMany({
    where: { id: { in: rows.flatMap((row) => [row.personId, row.grantedById]) } },
    select: { id: true, displayName: true },
  });
  const names = new Map(people.map((person) => [person.id, person.displayName]));
  return rows.map((row) => ({ id: row.id, name: names.get(row.personId) ?? "Unknown", grantedBy: names.get(row.grantedById) ?? "Unknown", reason: row.reason, expiresAt: row.expiresAt }));
}
