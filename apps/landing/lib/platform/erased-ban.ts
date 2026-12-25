// A ban outlives the account it was on. Erasure keeps a keyed hash of the Hack Club Auth id of a banned account (ErasedBan) and
// leaves the ban on the tombstone, so staff can still lift it; sign-in refuses that identity until it is lifted or has run out.
// Server only.
//
// API:
//   erasedBanHash(hcaId, env?) -> string | null          null while LOADOUT_BAN_HASH_KEY is unset or shorter than 32 characters
//   hasStandingBan(tx, personId, bannedAt, now)          whether a person's ban still holds
//   erasedBanRefusal(tx, hcaId, now)                     the sign-in error for an identity, or null when it may go on
import { createHmac } from "node:crypto";
import type { Prisma } from "../generated/prisma/client";
import { releaseExpiredBan } from "./moderation-data";
import { isBanActive } from "./moderation-rules";

const LABEL = "loadout-erased-ban-v1";
const MIN_KEY_LENGTH = 32;

// The key must never change: a record made under another key matches nobody.
export function erasedBanHash(hcaId: string, env: Record<string, string | undefined> = process.env): string | null {
  const key = env.LOADOUT_BAN_HASH_KEY?.trim() ?? "";
  if (key.length < MIN_KEY_LENGTH) return null;
  return createHmac("sha256", key).update(`${LABEL}:${hcaId}`).digest("hex");
}

// The same rule releaseExpiredBan applies: a flag with no open ban rows is a manual ban and stands.
export async function hasStandingBan(tx: Prisma.TransactionClient, personId: string, bannedAt: Date | null | undefined, now: Date): Promise<boolean> {
  if (!bannedAt) return false;
  const open = await tx.ban.findMany({ where: { personId, liftedAt: null }, select: { liftedAt: true, expiresAt: true } });
  return open.length === 0 || open.some((ban) => isBanActive(ban, now));
}

export async function erasedBanRefusal(tx: Prisma.TransactionClient, hcaId: string, now: Date): Promise<"account_closed" | "server_error" | null> {
  const identityHash = erasedBanHash(hcaId);
  // Without the key the records cannot be checked, so while there are any, nothing new is opened.
  if (!identityHash) return (await tx.erasedBan.count()) > 0 ? "server_error" : null;
  const record = await tx.erasedBan.findUnique({ where: { identityHash }, select: { personId: true } });
  if (!record) return null;
  const tombstone = await tx.person.findUnique({ where: { id: record.personId }, select: { bannedAt: true } });
  if (!tombstone || (tombstone.bannedAt && !(await releaseExpiredBan(record.personId, now)))) return "account_closed";
  // Lifted or run out: the record has done its job.
  await tx.erasedBan.deleteMany({ where: { identityHash } });
  return null;
}
