// Erasing a banned account keeps the ban reason, so whoever handles an appeal can see what was decided (privacy-erasure.ts). The
// reason is free text and may name the person, so who they are is taken out of it before it is kept. Server only.
//
// API:
//   scrubIdentity(text, { names, exact }) -> string   every whole-word match, in any case, becomes "[removed]"
//   scrubKeptBanReasons(tx, personId)                 rewrites the person's ban reasons; run before anything about them is erased
import type { Prisma } from "../generated/prisma/client";
import { openShipTo } from "./ship-to";

const REMOVED = "[removed]";
// The name sign-in gives an account that has none (hca.ts). "Builder" in it is an ordinary word, not the person's name.
const STAND_IN_NAME = /^Builder [A-Za-z0-9]{1,6}$/;

const escape = (term: string) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");

// `names` also go word by word, since people are mostly called by one of them; `exact` terms only as written.
export function scrubIdentity(text: string, identity: { names: readonly (string | null | undefined)[]; exact: readonly (string | null | undefined)[] }): string {
  const clean = (value: string | null | undefined) => value?.normalize("NFC").trim() ?? "";
  const terms = new Set(identity.exact.map(clean));
  for (const name of identity.names.map(clean)) {
    terms.add(name);
    if (!STAND_IN_NAME.test(name)) for (const word of name.split(/[\s-]+/)) if (word.length > 1) terms.add(word);
  }
  terms.delete("");
  if (terms.size === 0) return text;
  // Longest first, so a full name or an address goes as one before any word inside it.
  const any = [...terms].sort((a, b) => b.length - a.length).map(escape).join("|");
  return text.normalize("NFC").replace(new RegExp(`(?<![\\p{L}\\p{N}_])(?:${any})(?![\\p{L}\\p{N}_])`, "giu"), REMOVED);
}

export async function scrubKeptBanReasons(tx: Prisma.TransactionClient, personId: string): Promise<void> {
  const person = await tx.person.findUnique({ where: { id: personId }, select: { displayName: true, handle: true, email: true, slackId: true, banReason: true } });
  if (!person) return;
  // An open order's sealed address carries the name Hack Club Auth gave with it, which can differ from the name on the account.
  // Banning signs the person out, so no session holds one by now.
  const where = { where: { personId }, select: { shipTo: true } };
  const addresses = [...(await tx.shopOrder.findMany(where)), ...(await tx.customOrder.findMany(where))];
  const identity = {
    names: [person.displayName, ...addresses.map((row) => openShipTo(row.shipTo)?.name)],
    exact: [person.handle, person.email, person.slackId],
  };
  if (person.banReason) await tx.person.update({ where: { id: personId }, data: { banReason: scrubIdentity(person.banReason, identity) } });
  for (const ban of await tx.ban.findMany({ where: { personId, liftedAt: null }, select: { id: true, reason: true } })) {
    await tx.ban.update({ where: { id: ban.id }, data: { reason: scrubIdentity(ban.reason, identity) } });
  }
}
