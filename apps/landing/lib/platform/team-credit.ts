// Team credit (owner decisions, 10 Dec 2026; docs/superpowers/specs/2026-12-09-team-credit-design.md). Pure: no database.
// - The team's Ore for a ship is what one person would get for the same approved minutes (creditFor on the project total),
//   split between the journal authors by the minutes each kept. The split is exact and deterministic (allocateOre).
// - Each person is paid for their own approved entries, whether or not they are still on the team.
// - A clawback stops at a person's balance, so the ledger can hold more for a person on a ship than their share is worth.
//   That Ore is never paid to them a second time. For a solo ship every result here equals review-rules.ts oreOwed.
import { creditFor, journalDecision, type JournalActionKind } from "./review-rules";

export type Share = { personId: string; minutes: number };

// totalOre split by minutes, largest remainder first. Integer arithmetic, so no float drift. Ties go to the larger minutes, then
// to the lower person id, so the result does not depend on the input order. With no minutes at all everything goes to fallbackId.
export function allocateOre(totalOre: number, shares: readonly Share[], fallbackId: string): Map<string, number> {
  const minutes = new Map<string, number>();
  for (const share of shares) {
    const kept = Number.isFinite(share.minutes) && share.minutes > 0 ? Math.floor(share.minutes) : 0;
    minutes.set(share.personId, (minutes.get(share.personId) ?? 0) + kept);
  }
  const total = Math.max(0, Math.floor(totalOre));
  const sumMinutes = [...minutes.values()].reduce((sum, value) => sum + value, 0);
  if (sumMinutes === 0) return new Map(total > 0 ? [[fallbackId, total]] : []);
  const rows = [...minutes].filter(([, value]) => value > 0).map(([personId, value]) => ({ personId, value, ore: Math.floor((total * value) / sumMinutes), rest: (total * value) % sumMinutes }));
  let left = total - rows.reduce((sum, row) => sum + row.ore, 0);
  const order = [...rows].sort((a, b) => b.rest - a.rest || b.value - a.value || (a.personId < b.personId ? -1 : a.personId > b.personId ? 1 : 0));
  for (const row of order) {
    if (left <= 0) break;
    row.ore += 1;
    left -= 1;
  }
  return new Map(rows.sort((a, b) => (a.personId < b.personId ? -1 : a.personId > b.personId ? 1 : 0)).map((row) => [row.personId, row.ore]));
}

// One journal entry's approved minutes. fresh: decided in the cycle being given a verdict now. Not fresh: approved before.
export type CreditEntry = { authorId: string; keptMinutes: number; fresh: boolean };
export type CreditJournal = { authorId: string; minutes: number; status: string; reviewAction: string | null; keptMinutes: number | null };

// The same reading review-actions.ts forVerdict gives the verdict: an entry with no decision keeps all of its minutes (as in Pixl,
// where an entry is only touched to lower it), and a decided entry keeps what its decision keeps. Entries logging no time add nothing.
export function creditEntries(journals: readonly CreditJournal[]): CreditEntry[] {
  const out: CreditEntry[] = [];
  for (const entry of journals) {
    const fresh = entry.status !== "approved";
    if (!Number.isFinite(entry.minutes) || entry.minutes <= 0) continue;
    if (!entry.reviewAction) {
      out.push({ authorId: entry.authorId, keptMinutes: entry.minutes, fresh });
      continue;
    }
    const decided = journalDecision({ minutes: entry.minutes }, entry.reviewAction as JournalActionKind, entry.keptMinutes ?? undefined);
    out.push({ authorId: entry.authorId, keptMinutes: decided.ok ? decided.value.keptMinutes : 0, fresh });
  }
  return out;
}

const shares = (entries: readonly CreditEntry[], fresh: boolean): Share[] => entries.filter((entry) => entry.fresh === fresh).map((entry) => ({ personId: entry.authorId, minutes: entry.keptMinutes }));
const sumOf = (values: Iterable<number>): number => [...values].reduce((sum, value) => sum + value, 0);

// What each person holds for the ship beyond their share of the prior approved minutes: Ore a clawback could not take back.
// When the team holds no more than the prior minutes are worth, nobody holds any (and an old ship paid only to its owner is not
// offset against the owner's new work). Otherwise each person's excess is what they hold above their recomputed share.
function excessHeld(input: { ownerId: string; priorApprovedMinutes: number; entries: readonly CreditEntry[]; held: ReadonlyMap<string, number> }): Map<string, number> {
  const priorOre = creditFor({ approvedMinutes: input.priorApprovedMinutes });
  if (sumOf(input.held.values()) <= priorOre) return new Map();
  const due = allocateOre(priorOre, shares(input.entries, false), input.ownerId);
  const excess = new Map<string, number>();
  for (const [personId, ore] of input.held) excess.set(personId, Math.max(0, ore - (due.get(personId) ?? 0)));
  return excess;
}

export type TeamPay = { personId: string; ore: number; newMinutes: number };

// The most a paying step can add for the whole team: what one person would still be owed (review-rules.ts oreOwed), with
// creditedOre the hour credit everyone together holds for the ship. Ore held by someone with no new minutes counts too.
function teamPool(input: { priorApprovedMinutes: number; totalMinutes: number; held: ReadonlyMap<string, number> }): number {
  const priorOre = creditFor({ approvedMinutes: input.priorApprovedMinutes });
  return Math.max(0, creditFor({ approvedMinutes: input.totalMinutes }) - Math.max(priorOre, sumOf(input.held.values())));
}

// The Ore an approval pays each author. The new Ore (creditFor of the new total less creditFor of the prior total, as
// updateShipCredit) is split between the authors of this cycle's entries by the minutes they kept; with no such minutes it goes
// to the owner, as before. Each person's part is lowered by Ore they still hold from a clawback that fell short. The team's
// total is then capped the way oreOwed caps a solo ship (teamPool): when the parts add up to more, the pool is split between
// the same people in proportion to their parts, by allocateOre, so nobody's part rises. held: the confirmed approved_hours
// and adjustment Ore each person holds for the ship. The pays are ordered by person id.
export function teamApprovalPay(input: { ownerId: string; priorApprovedMinutes: number; totalMinutes: number; entries: readonly CreditEntry[]; held: ReadonlyMap<string, number> }): { ore: number; pays: TeamPay[] } {
  const added = Math.max(0, creditFor({ approvedMinutes: input.totalMinutes }) - creditFor({ approvedMinutes: input.priorApprovedMinutes }));
  const freshShares = shares(input.entries, true);
  const split = allocateOre(added, freshShares, input.ownerId);
  const excess = excessHeld(input);
  const minutesOf = (personId: string) => sumOf(freshShares.filter((share) => share.personId === personId).map((share) => share.minutes));
  const pays = [...split].map(([personId, share]) => ({ personId, ore: Math.max(0, share - (excess.get(personId) ?? 0)), newMinutes: minutesOf(personId) }));
  const pool = teamPool(input);
  if (sumOf(pays.map((pay) => pay.ore)) > pool) {
    const capped = allocateOre(pool, pays.map((pay) => ({ personId: pay.personId, minutes: pay.ore })), input.ownerId);
    for (const pay of pays) pay.ore = capped.get(pay.personId) ?? 0;
  }
  // One recipient (every solo ship): the minutes named are the project's new minutes, exactly as before team credit.
  if (pays.length === 1) pays[0].newMinutes = Math.max(0, Math.floor(input.totalMinutes) - Math.floor(input.priorApprovedMinutes));
  return { ore: sumOf(pays.map((pay) => pay.ore)), pays };
}

// The minutes a verdict's total takes off each entry when it credits less than the entries keep (the desk's "Credited hours"
// box), so that track progress takes the cut from the authors who did the work. This cycle's entries carry it first, in
// proportion to what each keeps; only what is left (a total below the hours approved before) comes off the earlier ones.
// minutes: what counts for the entry now. Returns the cut per entry id.
export type TotalCutEntry = { id: string; minutes: number; fresh: boolean };
export function totalCut(input: { priorApprovedMinutes: number; totalMinutes: number; entries: readonly TotalCutEntry[] }): Map<string, number> {
  const out = new Map<string, number>();
  const of = (fresh: boolean) => input.entries.filter((entry) => entry.fresh === fresh && entry.minutes > 0);
  let left = input.priorApprovedMinutes + sumOf(of(true).map((entry) => entry.minutes)) - input.totalMinutes;
  for (const group of [of(true), of(false)]) {
    const take = Math.min(left, sumOf(group.map((entry) => entry.minutes)));
    if (take <= 0) continue;
    // The same exact largest-remainder split as the Ore, with entries in place of people.
    for (const [id, cut] of allocateOre(take, group.map((entry) => ({ personId: entry.id, minutes: entry.minutes })), "")) if (cut > 0) out.set(id, cut);
    left -= take;
  }
  return out;
}

// A correction of one journal entry. The project's Ore moves from creditFor(prior) to creditFor(corrected), and the whole change
// belongs to the entry's author. Negative: the Ore to claw back from the author (the caller caps it at their balance). Positive:
// the Ore to pay, less what the author still holds from a clawback that fell short, and never more than the team pool (what
// one person holding the team's Ore would still be owed). entries: the approved entries before the correction. For a solo ship
// this equals oreOwed for a raise and the plain difference for a cut, as before.
export function correctionPay(input: { ownerId: string; authorId: string; priorApprovedMinutes: number; correctedMinutes: number; entries: readonly CreditEntry[]; held: ReadonlyMap<string, number> }): number {
  const delta = creditFor({ approvedMinutes: input.correctedMinutes }) - creditFor({ approvedMinutes: input.priorApprovedMinutes });
  if (delta <= 0) return delta;
  const pool = teamPool({ priorApprovedMinutes: input.priorApprovedMinutes, totalMinutes: input.correctedMinutes, held: input.held });
  return Math.min(pool, Math.max(0, delta - (excessHeld(input).get(input.authorId) ?? 0)));
}

// Per-person deflation on a team ship (the idea is Hack Club Ari's per-collaborator deflate; no code taken). A reviewer lowers one
// author's hours without touching the others': the cap is spread over that author's entries of this cycle in proportion to what each
// keeps now, whole minutes, the leftover minutes to the entries with the largest remainders (then the lower seq), so the entries add
// up to the cap exactly. A cap at or above what the author keeps changes nothing. Returns the new kept minutes per entry seq.
export type CapEntry = { seq: number; authorId: string; keptMinutes: number };
/** Marks an entry cut by a person's box, so a later pass can raise that person again. */
export const PERSON_CUT_REASON = "Lowered for this person at the verdict.";
export function capAuthorMinutes(entries: readonly CapEntry[], authorId: string, capMinutes: number): Map<number, number> {
  const own = entries.filter((entry) => entry.authorId === authorId && entry.keptMinutes > 0);
  const have = sumOf(own.map((entry) => entry.keptMinutes));
  const cap = Math.max(0, Math.floor(capMinutes));
  if (cap >= have) return new Map();
  if (have === 0) return new Map();
  const rows = own.map((entry) => ({ seq: entry.seq, kept: Math.floor((cap * entry.keptMinutes) / have), rest: (cap * entry.keptMinutes) % have }));
  let left = cap - sumOf(rows.map((row) => row.kept));
  for (const row of [...rows].sort((a, b) => b.rest - a.rest || a.seq - b.seq)) {
    if (left <= 0) break;
    row.kept += 1;
    left -= 1;
  }
  return new Map(rows.map((row) => [row.seq, row.kept]));
}

export type CreditedJournal = { authorId: string; status: string; minutes: number; reviewAction: string | null; keptMinutes: number | null; totalCutMinutes?: number | null };

/**
 * What each person on an approved ship is credited with now, and the most their entries claimed: the same rule as progress
 * (credited-progress-data.ts). A teammate has what their approved entries count; the builder has the rest of the total.
 */
export function creditedByPerson(ship: { ownerId: string; approvedMinutes: number; journals: readonly CreditedJournal[] }): Map<string, { now: number; claimed: number }> {
  const people = new Map<string, { now: number; claimed: number }>([[ship.ownerId, { now: 0, claimed: 0 }]]);
  for (const entry of ship.journals) {
    if (entry.status !== "approved") continue;
    const kept = entry.reviewAction ? (entry.keptMinutes ?? 0) : entry.minutes;
    const person = people.get(entry.authorId) ?? { now: 0, claimed: 0 };
    people.set(entry.authorId, { now: person.now + Math.max(0, kept - (entry.totalCutMinutes ?? 0)), claimed: person.claimed + Math.max(0, entry.minutes) });
  }
  const others = [...people].filter(([id]) => id !== ship.ownerId).reduce((sum, [, person]) => sum + person.now, 0);
  const own = people.get(ship.ownerId) as { now: number; claimed: number };
  const now = Math.max(0, ship.approvedMinutes - others);
  people.set(ship.ownerId, { now, claimed: Math.max(own.claimed, now) });
  return people;
}
