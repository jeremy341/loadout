// The team-credit split (owner decisions, 10 Dec 2026): the team's total is what one person would get for the same approved
// minutes, split between the authors deterministically; Ore a clawback could not take back is never paid twice, per person.
import { describe, expect, it } from "bun:test";
import { creditFor, oreOwed } from "./review-rules";
import { allocateOre, capAuthorMinutes, correctionPay, creditEntries, teamApprovalPay, totalCut, type CreditEntry } from "./team-credit";

const sum = (values: Iterable<number>): number => [...values].reduce((total, value) => total + value, 0);
const paid = (result: { pays: { personId: string; ore: number }[] }) => Object.fromEntries(result.pays.map((pay) => [pay.personId, pay.ore]));

describe("allocateOre", () => {
  it("splits the exact total by approved minutes", () => {
    const split = allocateOre(100, [{ personId: "a", minutes: 300 }, { personId: "b", minutes: 300 }], "a");
    expect(Object.fromEntries(split)).toEqual({ a: 50, b: 50 });
  });

  it("gives a remainder by the largest fraction, then by person id, whatever the input order", () => {
    const one = allocateOre(1, [{ personId: "b", minutes: 4 }, { personId: "a", minutes: 4 }], "b");
    const two = allocateOre(1, [{ personId: "a", minutes: 4 }, { personId: "b", minutes: 4 }], "b");
    expect(Object.fromEntries(one)).toEqual({ a: 1, b: 0 });
    expect(Object.fromEntries(two)).toEqual(Object.fromEntries(one));
    expect(Object.fromEntries(allocateOre(10, [{ personId: "a", minutes: 1 }, { personId: "b", minutes: 2 }], "a"))).toEqual({ a: 3, b: 7 });
  });

  it("adds one author's entries together and gives everything to the fallback when nobody kept minutes", () => {
    expect(Object.fromEntries(allocateOre(30, [{ personId: "a", minutes: 60 }, { personId: "a", minutes: 60 }, { personId: "b", minutes: 60 }], "a"))).toEqual({ a: 20, b: 10 });
    expect(Object.fromEntries(allocateOre(7, [{ personId: "b", minutes: 0 }], "owner"))).toEqual({ owner: 7 });
    expect(Object.fromEntries(allocateOre(0, [{ personId: "b", minutes: 30 }], "owner"))).toEqual({ b: 0 });
  });

  it("always sums to the total", () => {
    for (let total = 0; total < 60; total += 7) {
      for (const minutes of [[1, 1, 1], [5, 7, 11], [0, 3, 9], [59, 1, 1]]) {
        const split = allocateOre(total, minutes.map((m, index) => ({ personId: `p${index}`, minutes: m })), "p0");
        expect(sum(split.values())).toBe(total);
      }
    }
  });
});

describe("creditEntries", () => {
  it("reads approved entries as prior credit, and this cycle's entries in full unless a decision cut them", () => {
    const entries = creditEntries([
      { authorId: "a", minutes: 120, status: "approved", reviewAction: null, keptMinutes: null },
      { authorId: "a", minutes: 120, status: "approved", reviewAction: "partial", keptMinutes: 60 },
      { authorId: "b", minutes: 90, status: "logged", reviewAction: "approve-all", keptMinutes: 90 },
      { authorId: "b", minutes: 90, status: "logged", reviewAction: "reject", keptMinutes: 0 },
      { authorId: "c", minutes: 90, status: "logged", reviewAction: null, keptMinutes: null },
      { authorId: "c", minutes: 0, status: "logged", reviewAction: null, keptMinutes: null },
    ]);
    expect(entries).toEqual([
      { authorId: "a", keptMinutes: 120, fresh: false },
      { authorId: "a", keptMinutes: 60, fresh: false },
      { authorId: "b", keptMinutes: 90, fresh: true },
      { authorId: "b", keptMinutes: 0, fresh: true },
      { authorId: "c", keptMinutes: 90, fresh: true },
    ]);
  });
});

describe("teamApprovalPay", () => {
  const fresh = (authorId: string, keptMinutes: number): CreditEntry => ({ authorId, keptMinutes, fresh: true });
  const prior = (authorId: string, keptMinutes: number): CreditEntry => ({ authorId, keptMinutes, fresh: false });

  it("pays a solo builder exactly what oreOwed pays today", () => {
    for (const priorMinutes of [0, 60, 600]) {
      for (const totalMinutes of [priorMinutes, priorMinutes + 150, priorMinutes + 601]) {
        for (const credited of [0, creditFor({ approvedMinutes: priorMinutes }), creditFor({ approvedMinutes: priorMinutes }) + 35]) {
          const entries = [...(priorMinutes ? [prior("owner", priorMinutes)] : []), ...(totalMinutes > priorMinutes ? [fresh("owner", totalMinutes - priorMinutes)] : [])];
          const result = teamApprovalPay({ ownerId: "owner", priorApprovedMinutes: priorMinutes, totalMinutes, entries, held: new Map([["owner", credited]]) });
          const expected = oreOwed({ priorApprovedMinutes: priorMinutes, totalMinutes, creditedOre: credited });
          expect(result.ore).toBe(expected);
          expect(result.pays.filter((pay) => pay.ore > 0)).toEqual(expected > 0 ? [{ personId: "owner", ore: expected, newMinutes: totalMinutes - priorMinutes }] : []);
        }
      }
    }
  });

  it("splits a first approval by each author's kept minutes, and the total is what one person would get", () => {
    const result = teamApprovalPay({ ownerId: "a", priorApprovedMinutes: 0, totalMinutes: 610, entries: [fresh("a", 300), fresh("b", 310)], held: new Map() });
    expect(result.ore).toBe(creditFor({ approvedMinutes: 610 }));
    expect(paid(result)).toEqual({ a: 50, b: 52 });
    expect(result.pays.map((pay) => pay.newMinutes)).toEqual([300, 310]);
  });

  it("splits a rounded tenth between two tiny entries without paying it twice", () => {
    const result = teamApprovalPay({ ownerId: "b", priorApprovedMinutes: 0, totalMinutes: 8, entries: [fresh("a", 4), fresh("b", 4)], held: new Map() });
    expect(result.ore).toBe(1);
    expect(sum(result.pays.map((pay) => pay.ore))).toBe(1);
  });

  it("pays an update only to the authors of the new minutes", () => {
    const result = teamApprovalPay({ ownerId: "a", priorApprovedMinutes: 600, totalMinutes: 900, entries: [prior("a", 600), fresh("b", 300)], held: new Map([["a", 100]]) });
    expect(paid(result)).toEqual({ b: 50 });
  });

  it("does not pay a teammate again for Ore an unship could not take back, and still pays the others", () => {
    // After an unship the approved minutes are 0 again. a still holds 30 Ore of the earlier 50; b's 50 were all taken back.
    const result = teamApprovalPay({ ownerId: "a", priorApprovedMinutes: 0, totalMinutes: 600, entries: [fresh("a", 300), fresh("b", 300)], held: new Map([["a", 30], ["b", 0]]) });
    expect(paid(result)).toEqual({ a: 20, b: 50 });
  });

  it("never pays more in total than the approved minutes add", () => {
    const people = ["a", "b", "c"];
    for (let seed = 1; seed < 200; seed += 1) {
      const random = (n: number) => (seed * 7919 + n * 104729) % 97;
      const priorEntries = people.map((person, index) => prior(person, random(index) * 3));
      const freshEntries = people.map((person, index) => fresh(person, random(index + 5) * 4));
      const priorMinutes = sum(priorEntries.map((entry) => entry.keptMinutes));
      const totalMinutes = priorMinutes + sum(freshEntries.map((entry) => entry.keptMinutes));
      const held = new Map(people.map((person, index) => [person, random(index + 11) % 3 === 0 ? random(index + 13) : 0]));
      const result = teamApprovalPay({ ownerId: "a", priorApprovedMinutes: priorMinutes, totalMinutes, entries: [...priorEntries, ...freshEntries], held });
      const added = creditFor({ approvedMinutes: totalMinutes }) - creditFor({ approvedMinutes: priorMinutes });
      expect(sum(result.pays.map((pay) => pay.ore))).toBe(result.ore);
      expect(result.ore).toBeLessThanOrEqual(added);
      if (sum(held.values()) <= creditFor({ approvedMinutes: priorMinutes })) expect(result.ore).toBe(added);
    }
  });

  it("never lets the team hold more than one person would, even when the Ore held sits with someone who has no new minutes", () => {
    // d holds Ore from a clawback that fell short but wrote nothing new. The team total is capped the way oreOwed caps a solo ship.
    const people = ["a", "b", "c", "d"];
    for (let seed = 1; seed < 200; seed += 1) {
      const random = (n: number) => (seed * 7919 + n * 104729) % 97;
      const priorEntries = people.slice(0, 3).map((person, index) => prior(person, random(index) * 3));
      const freshEntries = people.slice(0, 2).map((person, index) => fresh(person, random(index + 5) * 4));
      const priorMinutes = sum(priorEntries.map((entry) => entry.keptMinutes));
      const totalMinutes = priorMinutes + sum(freshEntries.map((entry) => entry.keptMinutes));
      const held = new Map(people.map((person, index) => [person, random(index + 11) % 2 === 0 ? random(index + 13) : 0]));
      const result = teamApprovalPay({ ownerId: "a", priorApprovedMinutes: priorMinutes, totalMinutes, entries: [...priorEntries, ...freshEntries], held });
      const pool = Math.max(0, creditFor({ approvedMinutes: totalMinutes }) - Math.max(creditFor({ approvedMinutes: priorMinutes }), sum(held.values())));
      expect(sum(result.pays.map((pay) => pay.ore))).toBe(result.ore);
      expect(result.ore).toBeLessThanOrEqual(pool);
      for (const pay of result.pays) expect(pay.ore).toBeGreaterThanOrEqual(0);
    }
  });

  it("caps a re-approval after an unship when the Ore held belongs to someone whose entry was rejected (review case S1)", () => {
    // 50 + 50 paid, b spent 50, the unship took back only a's 50. b's entry is now rejected and a logged 600 minutes.
    const result = teamApprovalPay({ ownerId: "a", priorApprovedMinutes: 0, totalMinutes: 600, entries: [fresh("a", 600), fresh("b", 0)], held: new Map([["a", 0], ["b", 50]]) });
    expect(result.ore).toBe(50);
    expect(paid(result)).toEqual({ a: 50 });
  });

  it("caps an update ship when a teammate holds Ore a correction could not take back (review case S3)", () => {
    // a 300 and b 300 were paid 50 each; b's entry was corrected to 0 but b had spent it all. a's update adds 300 minutes.
    const result = teamApprovalPay({ ownerId: "a", priorApprovedMinutes: 300, totalMinutes: 600, entries: [prior("a", 300), prior("b", 0), fresh("a", 300)], held: new Map([["a", 50], ["b", 50]]) });
    expect(result.ore).toBe(0);
  });
});

describe("correctionPay", () => {
  it("pays a solo builder's upward correction exactly as today", () => {
    for (const credited of [0, 10, 60, 100]) {
      const result = correctionPay({ ownerId: "o", authorId: "o", priorApprovedMinutes: 60, correctedMinutes: 600, entries: [{ authorId: "o", keptMinutes: 60, fresh: false }], held: new Map([["o", credited]]) });
      expect(result).toBe(oreOwed({ priorApprovedMinutes: 60, totalMinutes: 600, creditedOre: credited }));
    }
  });

  it("charges the whole change to the corrected entry's author", () => {
    const entries: CreditEntry[] = [{ authorId: "a", keptMinutes: 300, fresh: false }, { authorId: "b", keptMinutes: 300, fresh: false }];
    expect(correctionPay({ ownerId: "a", authorId: "b", priorApprovedMinutes: 600, correctedMinutes: 360, entries, held: new Map([["a", 50], ["b", 50]]) })).toBe(-40);
    expect(correctionPay({ ownerId: "a", authorId: "b", priorApprovedMinutes: 600, correctedMinutes: 660, entries, held: new Map([["a", 50], ["b", 50]]) })).toBe(10);
  });

  it("does not pay back an author Ore a downward correction could not take", () => {
    // b's entry went from 300 to 0 minutes; only 10 of b's 50 Ore could be taken. Raising it back pays b 10, not 50.
    const entries: CreditEntry[] = [{ authorId: "a", keptMinutes: 300, fresh: false }, { authorId: "b", keptMinutes: 0, fresh: false }];
    expect(correctionPay({ ownerId: "a", authorId: "b", priorApprovedMinutes: 300, correctedMinutes: 600, entries, held: new Map([["a", 50], ["b", 40]]) })).toBe(10);
  });

  it("never pays an upward correction past what one person would hold for the corrected minutes (review case S2)", () => {
    // a kept 300 of a 600 minute claim, b 300. b spent 50, then b's entry went to 0 and nothing came back. Raising a's entry to
    // 600 minutes would make the ship worth 100 Ore, and the team already holds 100.
    const entries: CreditEntry[] = [{ authorId: "a", keptMinutes: 300, fresh: false }, { authorId: "b", keptMinutes: 0, fresh: false }];
    expect(correctionPay({ ownerId: "a", authorId: "a", priorApprovedMinutes: 300, correctedMinutes: 600, entries, held: new Map([["a", 50], ["b", 50]]) })).toBe(0);
    expect(correctionPay({ ownerId: "a", authorId: "a", priorApprovedMinutes: 300, correctedMinutes: 900, entries, held: new Map([["a", 50], ["b", 50]]) })).toBe(50);
  });
});

describe("capAuthorMinutes", () => {
  const entries = [
    { seq: 1, authorId: "ada", keptMinutes: 120 },
    { seq: 2, authorId: "ada", keptMinutes: 60 },
    { seq: 3, authorId: "sam", keptMinutes: 90 },
  ];

  it("spreads one author's cap over their entries and leaves the others alone", () => {
    const capped = capAuthorMinutes(entries, "ada", 90);
    expect([...capped]).toEqual([[1, 60], [2, 30]]);
    expect(capped.has(3)).toBe(false);
  });

  it("whole minutes add up to the cap exactly", () => {
    const capped = capAuthorMinutes([{ seq: 1, authorId: "ada", keptMinutes: 50 }, { seq: 2, authorId: "ada", keptMinutes: 50 }, { seq: 3, authorId: "ada", keptMinutes: 50 }], "ada", 100);
    expect([...capped.values()].reduce((a, b) => a + b, 0)).toBe(100);
  });

  it("a cap at or above what the author keeps changes nothing, and zero cuts everything", () => {
    expect(capAuthorMinutes(entries, "ada", 180).size).toBe(0);
    expect([...capAuthorMinutes(entries, "sam", 0)]).toEqual([[3, 0]]);
  });
});

it("a lowered total comes off this cycle's entries first, in proportion, and only then off earlier ones", () => {
  const entries = [{ id: "old", minutes: 300, fresh: false }, { id: "a", minutes: 600, fresh: true }, { id: "b", minutes: 200, fresh: true }];
  const cut = (totalMinutes: number) => Object.fromEntries(totalCut({ priorApprovedMinutes: 300, totalMinutes, entries }));
  expect(cut(1100)).toEqual({});
  expect(cut(700)).toEqual({ a: 300, b: 100 });
  expect(cut(200)).toEqual({ a: 600, b: 200, old: 100 });
});
