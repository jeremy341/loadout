import { describe, expect, test } from "bun:test";
import { evidenceFlags, type EvidenceFlagInput, type FlagJournal } from "./evidence-flags";

const LONG = "Built the parser for the config format, wrote tests for every token kind and fixed the error messages for bad input files.";
type EntryExtra = { body?: string; authorId?: string };
const entry = (seq: number, hours: number, at: string, extra: EntryExtra = {}): FlagJournal => {
  const authorId = extra.authorId ?? "ada";
  return { seq, authorId, authorName: authorId === "ada" ? "Ada" : "Sam", hours, body: extra.body ?? `Entry ${seq} worked on things.`, createdAt: new Date(at) };
};
const input = (over: Partial<EvidenceFlagInput> = {}): EvidenceFlagInput => ({
  kind: "software",
  journals: [],
  days: [],
  linked: new Set(["ada"]),
  otherEntries: [],
  names: new Map([["ada", "Ada"], ["sam", "Sam"]]),
  ...over,
});
const kinds = (i: EvidenceFlagInput) => evidenceFlags(i).map((flag) => `${flag.kind}:${flag.severity}`);

describe("evidence flags", () => {
  test("a clean ship has none", () => {
    expect(kinds(input({ journals: [entry(1, 2, "2026-12-02T10:00:00Z")], days: [{ personId: "ada", day: "2026-12-02", seconds: 7200 }] }))).toEqual([]);
  });

  test("a very long day warns, and an impossible one is serious", () => {
    expect(kinds(input({ days: [{ personId: "ada", day: "2026-12-02", seconds: 13 * 3600 }] }))).toEqual(["marathon-day:warn"]);
    expect(kinds(input({ days: [{ personId: "ada", day: "2026-12-02", seconds: 17 * 3600 }] }))).toEqual(["marathon-day:danger"]);
  });

  test("journal hours well above tracked time warn, for a builder with Hackatime linked", () => {
    const journals = [entry(1, 6, "2026-12-02T10:00:00Z")];
    const days = [{ personId: "ada", day: "2026-12-02", seconds: 3600 }];
    expect(kinds(input({ journals, days }))).toEqual(["hours-gap:warn"]);
    expect(kinds(input({ journals, days, linked: new Set() }))).toEqual([]);
  });

  test("an entry with time but no coding that day or the day before warns", () => {
    const days = [{ personId: "ada", day: "2026-12-01", seconds: 3600 * 3 }];
    expect(kinds(input({ journals: [entry(1, 2, "2026-12-02T10:00:00Z")], days }))).toEqual([]);
    expect(kinds(input({ journals: [entry(2, 2, "2026-12-05T10:00:00Z")], days }))).toEqual(["idle-journal:warn"]);
    expect(kinds(input({ journals: [entry(3, 0.5, "2026-12-05T10:00:00Z")], days }))).toEqual([]);
  });

  test("the same long text on another project is serious, short text is not compared", () => {
    const journals = [entry(1, 0, "2026-12-02T10:00:00Z", { body: LONG }), entry(2, 0, "2026-12-02T10:00:00Z", { body: "Fixed a bug." })];
    const otherEntries = [{ body: LONG.toUpperCase(), projectTitle: "Old thing", projectSeq: 100004 }, { body: "Fixed a bug.", projectTitle: "Old thing", projectSeq: 100004 }];
    const flags = evidenceFlags(input({ journals, otherEntries }));
    expect(flags.map((flag) => flag.key)).toEqual(["copied-journal:1:100004"]);
    expect(flags[0].severity).toBe("danger");
  });

  test("a Hardware ship is not compared with tracked time", () => {
    expect(kinds(input({ kind: "hardware", journals: [entry(1, 6, "2026-12-02T10:00:00Z")], days: [{ personId: "ada", day: "2026-12-02", seconds: 20 * 3600 }] }))).toEqual([]);
  });

  test("serious flags come first", () => {
    const journals = [entry(1, 0, "2026-12-02T10:00:00Z", { body: LONG })];
    const flags = evidenceFlags(input({ journals, days: [{ personId: "ada", day: "2026-12-02", seconds: 13 * 3600 }], otherEntries: [{ body: LONG, projectTitle: "X", projectSeq: 2 }] }));
    expect(flags.map((flag) => flag.kind)).toEqual(["copied-journal", "marathon-day"]);
  });
});
