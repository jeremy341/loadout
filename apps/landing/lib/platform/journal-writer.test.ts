import { describe, expect, test } from "bun:test";
import { formatHours } from "./journal";
import { hoursToOre } from "./ledger";
import {
  PHOTO_ALT_FALLBACK,
  bodyWithPhotos,
  checkPhotoAlt,
  draftKey,
  insertBlock,
  photoAltText,
  photoMarkdown,
  photosInText,
  photosOutsideText,
  joinHours,
  oreEstimate,
  oreEstimateLine,
  photoRuleApplies,
  photosNeeded,
  previewEntry,
  splitHours,
} from "./journal-writer";
import { checkLapseUrl } from "./lapse";

describe("photosNeeded", () => {
  test("one photo per 4 hours, at least one, as in Pixl", () => {
    expect(photosNeeded(0.25)).toBe(1);
    expect(photosNeeded(4)).toBe(1);
    expect(photosNeeded(4.25)).toBe(2);
    expect(photosNeeded(8)).toBe(2);
    expect(photosNeeded(8.25)).toBe(3);
    expect(photosNeeded(12)).toBe(3);
    expect(photosNeeded(20)).toBe(5);
  });
  test("never more than one entry can hold, and bad input counts as one photo", () => {
    expect(photosNeeded(24)).toBe(6);
    expect(photosNeeded(100)).toBe(6);
    expect(photosNeeded(0)).toBe(1);
    expect(photosNeeded(Number.NaN)).toBe(1);
    expect(photosNeeded(-3)).toBe(1);
  });
});

describe("Ore estimate", () => {
  test("10 Ore per approved hour, rounded like the ledger", () => {
    expect(oreEstimate(1)).toBe(10);
    expect(oreEstimate(2.5)).toBe(25);
    expect(oreEstimate(0.25)).toBe(hoursToOre(0.25));
    expect(oreEstimate(1.75)).toBe(hoursToOre(1.75));
    expect(oreEstimate(Number.NaN)).toBe(0);
  });
  test("only the owner gets the line, and only when there are hours", () => {
    expect(oreEstimateLine(2.5, true)).toBe("About 25 Ore once approved.");
    expect(oreEstimateLine(2.5, false)).toBeNull();
    expect(oreEstimateLine(0, true)).toBeNull();
    expect(oreEstimateLine(Number.NaN, true)).toBeNull();
  });
});

describe("hours helpers", () => {
  test("split and join round trip in quarter hours", () => {
    expect(splitHours(2.75)).toEqual({ hours: 2, minutes: 45 });
    expect(joinHours(2, 45)).toBe(2.75);
    expect(joinHours("", "0")).toBe(0);
    expect(joinHours("x", "15")).toBe(0.25);
  });
});

describe("alt text and Lapse rules", () => {
  test("alt text is required and capped", () => {
    expect(checkPhotoAlt("  A   board on a desk ")).toEqual({ ok: true, value: "A board on a desk" });
    expect(checkPhotoAlt("   ").ok).toBe(false);
    expect(checkPhotoAlt(undefined).ok).toBe(false);
    expect(checkPhotoAlt("x".repeat(201)).ok).toBe(false);
  });
  test("a Lapse link is optional and accepts HTTPS when no host list is configured", () => {
    expect(checkLapseUrl("")).toEqual({ ok: true, value: null });
    expect(checkLapseUrl("https://video.example.test/watch")).toEqual({ ok: true, value: "https://video.example.test/watch" });
    expect(checkLapseUrl("http://video.example.test/watch").ok).toBe(false);
    expect(checkLapseUrl("javascript:alert(1)").ok).toBe(false);
  });
});

describe("previewEntry", () => {
  const date = new Date("2026-11-17T10:00:00Z");
  test("builds what a visitor reads and carries no Ore or Lapse", () => {
    const model = previewEntry({ title: "  Wired   the board ", body: "Soldered it.", hours: 2.5, date, photos: [{ id: "p1", alt: "Board", width: 10, height: 5 }] });
    expect(model.title).toBe("Wired the board");
    expect(model.hoursText).toBe("2.5 hours logged");
    expect(model.dateIso).toBe(date.toISOString());
    expect(model.empty).toBe(false);
    expect(model.photos).toHaveLength(1);
    expect(JSON.stringify(model)).not.toMatch(/ore|lapse/i);
  });
  test("an empty title and body get plain fallbacks", () => {
    const model = previewEntry({ title: " ", body: "  ", hours: 1, date });
    expect(model.title).toBe("Untitled entry");
    expect(model.empty).toBe(true);
    expect(model.hoursText).toBe("1 hour logged");
  });
});

test("the photo rule fails closed when the set day is missing or invalid", () => {
  const entry = new Date("2026-12-02T00:00:00Z");
  // With no usable cutoff the rule covers every entry, so the uploads-on gate still checks photos instead of passing them all.
  expect(photoRuleApplies(entry, {})).toBe(true);
  expect(photoRuleApplies(entry, { LOADOUT_PHOTO_RULE_FROM: "not-a-date" })).toBe(true);
  // A real cutoff still limits the rule to entries created on or after that day.
  expect(photoRuleApplies(entry, { LOADOUT_PHOTO_RULE_FROM: "2026-12-01" })).toBe(true);
  expect(photoRuleApplies(new Date("2026-11-30T00:00:00Z"), { LOADOUT_PHOTO_RULE_FROM: "2026-12-01" })).toBe(false);
});

test("the draft key is per project and per entry", () => {
  expect(draftKey("p1")).toBe("loadout-journal-draft:p1:new");
  expect(draftKey("p1", "e1")).toBe("loadout-journal-draft:p1:e1");
});

describe("photos placed in the text", () => {
  const cdn = "https://cdn.hackclub.com/0199a0b1-aaaa-bbbb-cccc-0123456789ab/x.jpg";
  const photos = [
    { id: "one", alt: "" },
    { id: "two", alt: "A driver board", src: cdn },
  ];

  test("the text decides which uploads the entry holds, and what they are called", () => {
    const body = `Start\n\n![A red board](/api/journal-media/one)\n\nEnd`;
    expect(photosInText(body, photos)).toEqual([{ id: "one", alt: "A red board" }]);
    expect(photosOutsideText(body, photos).map((photo) => photo.id)).toEqual(["two"]);
    expect(photosInText(`![](${cdn})`, photos)).toEqual([{ id: "two", alt: "A driver board" }]);
  });

  test("an address that only mentions a photo does not place it", () => {
    expect(photosInText(`[link](${cdn}) and /api/journal-media/one`, photos)).toEqual([]);
  });

  test("a file name becomes a description that cannot break the Markdown", () => {
    expect(photoAltText("IMG_(1)[final].JPG")).toBe("IMG 1 final");
    expect(photoAltText("___.png")).toBe(PHOTO_ALT_FALLBACK);
    expect(photoMarkdown("a ] b", cdn)).toBe(`![a b](${cdn})`);
  });

  test("a block lands on its own lines, at the cursor or at the end", () => {
    expect(insertBlock("one\n\ntwo", 4, "X")).toBe("one\n\nX\n\ntwo");
    expect(insertBlock("one", null, "X")).toBe("one\n\nX");
    expect(insertBlock("", null, "X")).toBe("X");
  });

  test("an older entry gets the photos it lists put after its text, once", () => {
    const once = bodyWithPhotos("Words", [photos[1]]);
    expect(once).toBe(`Words\n\n![A driver board](${cdn})`);
    expect(bodyWithPhotos(once, [photos[1]])).toBe(once);
  });

  test("an approved entry says what was approved", () => {
    const at = new Date("2026-12-01T10:00:00Z");
    expect(previewEntry({ title: "t", body: "b", hours: 2, date: at, approvedMinutes: 90 }).hoursText).toBe(`1.5 of ${formatHours(2)} approved`);
    expect(previewEntry({ title: "t", body: "b", hours: 2, date: at, approvedMinutes: 120 }).hoursText).toBe(`${formatHours(2)} approved`);
    expect(previewEntry({ title: "t", body: "b", hours: 2, date: at }).hoursText).toBe(`${formatHours(2)} logged`);
  });
});
