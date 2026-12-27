import { describe, expect, it } from "bun:test";
import { BUILDER_CODES, checkShip, firstTriggerBlocker, journalTextLength, journalTextNeeded, needsChangeNote, SHIP_CODES, type ShipContext, type ShipJournal, type ShipProject } from "./ship-gate";

const NOW = new Date("2026-11-17T12:00:00Z");
const good: ShipProject = {
  status: "draft",
  description: "A small tool that turns a messy log file into a clean table.",
  track: "Tools",
  repoUrl: "https://github.com/someone/log-table",
  demoUrl: "https://demo.example.dev/app",
};
const entry = (hours = 2, length = 400, lapseUrl: string | null = null): ShipJournal => ({ hours, body: "x".repeat(length), lapseUrl });
const codes = (project: ShipProject, journals: ShipJournal[], context: ShipContext = {}) => checkShip(project, journals, NOW, context).blockers.map((b) => b.code);
const ready: ShipContext = { attested: true, eligibilityRefusal: null, lapseHosts: [] };

const note = () => "n".repeat(100);

describe("checkShip", () => {
  it("passes a complete project", () => {
    const result = checkShip(good, [entry()], NOW, ready);
    expect(result.ok).toBe(true);
    expect(result.blockers).toEqual([]);
  });

  it("lists blockers in checklist order", () => {
    const empty = { ...good, description: null, track: null, repoUrl: null, demoUrl: null };
    expect(codes(empty, [])).toEqual(["description_required", "track_required", "source_required", "demo_required", "eligibility_blocked", "attestation_required"]);
  });

  it("needs a description of 40 characters", () => {
    expect(codes({ ...good, description: "x".repeat(39) }, [entry()], ready)).toEqual(["description_required"]);
    expect(codes({ ...good, description: " ".repeat(10) + "x".repeat(40) + " " }, [entry()], ready)).toEqual([]);
    expect(checkShip({ ...good, description: "short" }, [entry()], NOW, ready).blockers[0].message).toContain("40 characters");
  });

  it("needs one of the four tracks", () => {
    expect(codes({ ...good, track: null }, [entry()], ready)).toEqual(["track_required"]);
    expect(codes({ ...good, track: "Games" }, [entry()], ready)).toEqual(["track_required"]);
    for (const track of ["Tools", "Systems", "Compute", "Hardware"]) {
      const journals = track === "Hardware" ? [entry(2, 400, "https://clips.example.test/watch")] : [entry()];
      expect(codes({ ...good, track }, journals, ready)).toEqual([]);
    }
  });

  it("needs a public https source address", () => {
    expect(codes({ ...good, repoUrl: "" }, [entry()], ready)).toEqual(["source_required"]);
    expect(codes({ ...good, repoUrl: "http://github.com/a/b" }, [entry()], ready)).toEqual(["source_invalid"]);
    expect(codes({ ...good, repoUrl: "https://localhost/a" }, [entry()], ready)).toEqual(["source_invalid"]);
  });

  it("needs a public https demo address", () => {
    expect(codes({ ...good, demoUrl: "" }, [entry()], ready)).toEqual(["demo_required"]);
    expect(codes({ ...good, demoUrl: null }, [entry()], ready)).toEqual(["demo_required"]);
    expect(codes({ ...good, demoUrl: "   " }, [entry()], ready)).toEqual(["demo_required"]);
    expect(codes({ ...good, track: "Hardware", demoUrl: null }, [entry(2, 400, "https://clips.example.test/watch")], ready)).toEqual(["demo_required"]);
    expect(codes({ ...good, demoUrl: "https://demo.example.dev/app" }, [entry()], ready)).toEqual([]);
    expect(codes({ ...good, demoUrl: "ftp://x.dev" }, [entry()], ready)).toEqual(["demo_invalid"]);
  });

  it("ships with no journal, as in Pixl", () => {
    expect(codes(good, [], ready)).toEqual([]);
    expect(checkShip(good, [], NOW, ready).items.some((item) => item.code === "journal_too_short")).toBe(false);
  });

  it("needs 100 characters per logged hour on an entry that logs time, and only a body on one that logs none", () => {
    expect(codes(good, [entry(0, 1)], ready)).toEqual([]);
    expect(codes(good, [entry(1, 99)], ready)).toEqual(["journal_too_short"]);
    expect(codes(good, [entry(1, 100)], ready)).toEqual([]);
    expect(codes(good, [entry(0.25, 100)], ready)).toEqual([]);
    expect(codes(good, [entry(4, 399)], ready)).toEqual(["journal_too_short"]);
    expect(codes(good, [entry(4, 400)], ready)).toEqual([]);
  });

  it("does not count image embeds as text", () => {
    const body = "x".repeat(60) + "![shot](https://img.example.dev/" + "a".repeat(200) + ".png)";
    expect(codes(good, [{ hours: 1, body }], ready)).toEqual(["journal_too_short"]);
  });

  it("has no entry-per-hours rule", () => {
    expect(codes(good, [entry(40, 4000)], ready)).toEqual([]);
  });

  it("holds eligibility and the tick", () => {
    const refused: ShipContext = { attested: true, eligibilityRefusal: "We need your birthday." };
    expect(codes(good, [entry()], refused)).toEqual(["eligibility_blocked"]);
    expect(checkShip(good, [entry()], NOW, refused).blockers[0].message).toBe("We need your birthday.");
    expect(codes(good, [entry()], { attested: false })).toEqual(["eligibility_blocked", "attestation_required"]);
    expect(codes(good, [entry()])).toEqual(["eligibility_blocked", "attestation_required"]);
  });

  it("waits for the README text and never blocks on it", () => {
    const item = checkShip(good, [entry()], NOW, ready).items.find((i) => i.code === "readme_waiting");
    expect(item?.state).toBe("waiting");
    expect(item?.message).toBe("The README can't be read from this source address yet. It does not block you.");
  });

  it("blocks on README text that is too short or empty", () => {
    expect(codes(good, [entry()], { ...ready, readmeText: "too few words" })).toEqual(["readme_too_short"]);
    expect(codes(good, [entry()], { ...ready, readmeText: "" })).toEqual(["readme_missing"]);
    expect(codes(good, [entry()], { ...ready, readmeText: Array(120).fill("word").join(" ") })).toEqual([]);
  });

  it("says only GitHub is read when there is no README to read", () => {
    const hosted = { ...good, repoUrl: "https://gitlab.com/someone/log-table" };
    const blocker = checkShip(hosted, [entry()], NOW, { ...ready, readmeText: "" }).blockers[0];
    expect(blocker.code).toBe("readme_missing");
    expect(blocker.message).toContain("Only GitHub repositories are read");
  });

  it("waits for unknown Lapse availability and only blocks on a known empty source", () => {
    const software = checkShip(good, [entry()], NOW, ready).items;
    expect(software.filter((i) => i.state === "waiting").map((i) => i.code)).toEqual(["cover_waiting", "images_waiting", "readme_waiting", "address_waiting", "hackatime_waiting"]);
    const hardwareProject = { ...good, track: "Hardware" };
    const unknown = checkShip(hardwareProject, [entry()], NOW, ready);
    expect(unknown.blockers.map((blocker) => blocker.code)).not.toContain("lapse_required");
    expect(unknown.items.find((item) => item.code === "lapse_required")?.state).toBe("waiting");

    const knownEmpty = checkShip(hardwareProject, [entry(2, 400, "javascript:alert(1)")], NOW, { ...ready, lapseRecordings: 0 });
    expect(knownEmpty.blockers.map((blocker) => blocker.code)).toContain("lapse_required");

    const withJournalLapse = checkShip(hardwareProject, [entry(2, 400, "https://clips.example.test/watch")], NOW, ready);
    expect(withJournalLapse.items.find((item) => item.code === "lapse_required")?.state).toBe("pass");

    const withFetchedLapse = checkShip(hardwareProject, [entry()], NOW, { ...ready, lapseRecordings: 2 });
    expect(withFetchedLapse.items.find((item) => item.code === "lapse_required")?.state).toBe("pass");
    expect(software.some((item) => item.code === "lapse_required")).toBe(false);
  });

  it("waits for unreadable Hardware sources and build status", () => {
    const result = checkShip({ ...good, track: "Hardware" }, [entry()], NOW, ready);
    for (const code of ["bom_missing", "step_missing", "cad_source_missing", "readme_no_image", "build_media_missing"]) {
      expect(result.items.find((item) => item.code === code)?.state).toBe("waiting");
      expect(result.blockers.map((blocker) => blocker.code)).not.toContain(code);
    }
  });

  it("blocks known missing Hardware build files and README images", () => {
    const readmeText = Array(120).fill("word").join(" ");
    const result = checkShip({ ...good, track: "Hardware" }, [entry()], NOW, { ...ready, repoFiles: [], readmeText });
    expect(result.blockers.map((blocker) => blocker.code)).toEqual(["bom_missing", "step_missing", "cad_source_missing", "readme_no_image"]);
  });

  it("passes the Hardware file checks when the repository and README contain the required sources", () => {
    const readmeText = Array(120).fill("word").join(" ") + "\n\n![Board](./images/board.png)";
    const result = checkShip({ ...good, track: "Hardware" }, [entry()], NOW, {
      ...ready,
      repoFiles: ["bom.csv", "models/case.STEP", "cad/enclosure.FCStd"],
      readmeText,
    });
    for (const code of ["bom_missing", "step_missing", "cad_source_missing", "readme_no_image"]) {
      expect(result.items.find((item) => item.code === code)?.state).toBe("pass");
    }
  });

  it("ships a complete KiCad board with editable sources and an automatically linked Lapse", () => {
    const readmeText = Array(120).fill("word").join(" ") + "\n\n![Board](./images/board.png)";
    const context: ShipContext = {
      ...ready,
      repoFiles: ["pcb/controller.kicad_pcb", "pcb/controller.kicad_sch", "pcb/controller.kicad_pro", "exports/controller.step", "bom.csv"],
      readmeText,
      lapseRecordings: 1,
      finishedBuild: true,
    };
    // A finished build needs a video demo, as in Pixl.
    const project = { ...good, track: "Hardware", demoUrl: "https://youtu.be/controller-demo" };
    const result = checkShip(project, [entry()], NOW, context);
    expect(result.items.find((item) => item.code === "cad_source_missing")?.state).toBe("pass");
    expect(result.ok).toBe(true);
    expect(firstTriggerBlocker(result)).toBeNull();

    const exportOnly = checkShip(project, [entry()], NOW, {
      ...context,
      repoFiles: ["pcb/controller.kicad_pro", "exports/controller.step", "exports/controller.gbr", "bom.csv"],
    });
    expect(exportOnly.ok).toBe(false);
    expect(exportOnly.blockers.map((blocker) => blocker.code)).toEqual(["cad_source_missing"]);
    expect(firstTriggerBlocker(exportOnly)?.code).toBe("cad_source_missing");
  });

  it("accepts an Onshape README link as the CAD source", () => {
    const readmeText = Array(120).fill("word").join(" ") + "\n\nhttps://cad.onshape.com/documents/example";
    const result = checkShip({ ...good, track: "Hardware" }, [entry()], NOW, { ...ready, repoFiles: [], readmeText });
    expect(result.items.find((item) => item.code === "cad_source_missing")?.state).toBe("pass");
  });

  it("refuses a locked project first", () => {
    for (const status of ["submitted", "in-review", "second-pass", "approved", "banned"]) {
      expect(codes({ ...good, status }, [entry()], ready)).toEqual(["status_locked"]);
    }
    expect(codes({ ...good, status: "logging" }, [entry()], ready)).toEqual([]);
  });

  it("needs a 100 character change note after needs-changes, on an update and on a repeat resubmit", () => {
    const note = "n".repeat(100);
    expect(codes({ ...good, status: "needs-changes" }, [entry()], ready)).toEqual(["change_note_required"]);
    expect(codes({ ...good, status: "needs-changes" }, [entry()], { ...ready, changeNote: "n".repeat(99) })).toEqual(["change_note_required"]);
    expect(codes({ ...good, status: "needs-changes" }, [entry()], { ...ready, changeNote: note })).toEqual([]);
    expect(codes({ ...good, isUpdate: true }, [entry(5, 500)], ready)).toEqual(["change_note_required"]);
    expect(codes({ ...good, resubmitCount: 1 }, [entry()], ready)).toEqual(["change_note_required"]);
    expect(needsChangeNote(good)).toBe(false);
  });

  it("refuses an update with fewer than 5 new hours, counting from the prior approved minutes", () => {
    const update = { ...good, isUpdate: true };
    const note = "n".repeat(100);
    // 6.5 hours logged in all, 2 hours (120 minutes) already approved: 4.5 new hours, short by half an hour.
    const short = checkShip(update, [entry(6.5, 800)], NOW, { ...ready, changeNote: note, priorApprovedMinutes: 120 });
    expect(short.blockers.map((b) => b.code)).toEqual(["update_minimum"]);
    expect(short.blockers[0].message).toContain("5 new hours");
    expect(short.blockers[0].message).toContain("You need 0.5 hours more"); // the gap is counted against 5 hours, not the old 2.5
    // 7 hours in all: exactly 5 new hours passes.
    expect(codes(update, [entry(7, 800)], { ...ready, changeNote: note, priorApprovedMinutes: 120 })).toEqual([]);
    // No prior minutes: the whole journal counts. 4.5 hours was enough under the old 2.5 hour rule and is not now.
    expect(codes(update, [entry(4.5, 800)], { ...ready, changeNote: note })).toEqual(["update_minimum"]);
    // A reviewed entry's claimed hours can exceed what the reviewer kept. Only kept minutes count as new work.
    const partiallyKept: ShipJournal = { ...entry(7, 800), keptMinutes: 120 };
    expect(codes(update, [partiallyKept], { ...ready, changeNote: note, priorApprovedMinutes: 120 })).toEqual(["update_minimum"]);
  });

  it("counts only entries written since the last approval when the entries say which were approved", () => {
    const update = { ...good, isUpdate: true };
    const context = { ...ready, changeNote: note(), priorApprovedMinutes: 120 };
    // The 10 approved hours were credited at 2 hours (a ship total lower than the entries, as Pixl allows). They never count again.
    const approved: ShipJournal = { ...entry(10, 1000), approved: true };
    expect(codes(update, [approved, { ...entry(4.5, 800), approved: false }], context)).toEqual(["update_minimum"]);
    expect(codes(update, [approved, { ...entry(5, 800), approved: false }], context)).toEqual([]);
  });

  it("counts an entry the last review cut in full, since shipping again clears the cut", () => {
    const update = { ...good, isUpdate: true, status: "needs-changes" };
    const context = { ...ready, changeNote: note(), priorApprovedMinutes: 600 };
    const approved: ShipJournal = { ...entry(10, 1000), approved: true, keptMinutes: 600 };
    expect(codes(update, [approved, { ...entry(5, 800), approved: false, keptMinutes: 0 }], context)).toEqual([]);
    expect(codes(update, [approved, { ...entry(4.5, 800), approved: false, keptMinutes: 0 }], context)).toEqual(["update_minimum"]);
  });

  it("keeps Pixl's rule for a resubmit after needs changes: no hour minimum", () => {
    const note = "n".repeat(100);
    expect(codes({ ...good, status: "needs-changes" }, [entry(1, 300)], { ...ready, changeNote: note })).toEqual([]);
  });

  it("asks for new hours when hours were approved before, even once a rejection has ended the update", () => {
    const context = { ...ready, changeNote: note(), priorApprovedMinutes: 600 };
    const approved: ShipJournal = { ...entry(10, 1000), approved: true };
    expect(codes(good, [approved, { ...entry(4.5, 800), approved: false }], context)).toEqual(["update_minimum"]);
    expect(codes(good, [approved, { ...entry(5, 800), approved: false }], context)).toEqual([]);
  });

  it("only uses documented codes", () => {
    const result = checkShip({ ...good, track: "Hardware", status: "needs-changes" }, [entry(12, 10)], NOW, { readmeText: "few" });
    for (const item of result.items) expect(SHIP_CODES).toContain(item.code);
  });
});

describe("firstTriggerBlocker", () => {
  it("skips the two codes the dialog clears", () => {
    expect(firstTriggerBlocker(checkShip(good, [entry()], NOW, ready))).toBeNull();
    expect(firstTriggerBlocker(checkShip({ ...good, status: "needs-changes" }, [entry()], NOW, ready))).toBeNull();
    const blocked = firstTriggerBlocker(checkShip({ ...good, description: null }, [entry()], NOW, ready));
    expect(blocked?.code).toBe("description_required");
    expect(BUILDER_CODES).toEqual(["attestation_required", "change_note_required"]);
  });
});

describe("journal text helpers", () => {
  it("needs 100 characters per logged hour, at least 100, and none beyond a body when no time is logged", () => {
    expect(journalTextNeeded(0.25)).toBe(100);
    expect(journalTextNeeded(1)).toBe(100);
    expect(journalTextNeeded(2.5)).toBe(250);
    expect(journalTextNeeded(0)).toBe(0);
    expect(journalTextNeeded(Number.NaN)).toBe(0);
  });
  it("measures text without image embeds", () => {
    expect(journalTextLength("  hello ![a](https://x.dev/i.png) ")).toBe(5);
  });
  it("does not count invisible characters, emoji, markup or link addresses as writing", () => {
    expect(journalTextLength("😀".repeat(50))).toBe(0);
    expect(journalTextLength("\u200B".repeat(100))).toBe(0);
    expect(journalTextLength('<img src="data:image/png;base64,AAAA" />')).toBe(0);
    expect(journalTextLength("[a very long label](https://example.com/a/very/long/url)")).toBe(17);
  });
});

describe("the image check and the uploads flag", () => {
  const withPhotos = (hours: number, photos: number, photoRule = true): ShipJournal => ({ ...entry(hours), photos, photoRule });
  const onReady: ShipContext = { ...ready, uploadsOn: true };

  it("only waits while uploads are off, even with entries that have no photos", () => {
    const result = checkShip(good, [withPhotos(9, 0)], NOW, ready);
    expect(result.items.find((i) => i.code === "images_waiting")?.state).toBe("waiting");
    expect(result.items.some((i) => i.code === "journal_images")).toBe(false);
    expect(result.blockers.map((b) => b.code)).not.toContain("journal_images");
  });

  it("blocks when uploads are on and an entry has fewer photos than its hours need", () => {
    expect(codes(good, [withPhotos(2, 0)], onReady)).toContain("journal_images");
    expect(codes(good, [withPhotos(4.25, 1)], onReady)).toContain("journal_images");
    expect(codes(good, [withPhotos(8.25, 2)], onReady)).toContain("journal_images");
    expect(checkShip(good, [withPhotos(2, 0)], NOW, onReady).items.some((i) => i.code === "images_waiting")).toBe(false);
  });

  it("passes when each entry has the photos its hours need", () => {
    expect(codes(good, [withPhotos(4, 1)], onReady)).not.toContain("journal_images");
    expect(codes(good, [withPhotos(8, 2)], onReady)).not.toContain("journal_images");
    expect(codes(good, [withPhotos(12, 3)], onReady)).not.toContain("journal_images");
  });

  it("leaves out entries created before the rule starts", () => {
    expect(codes(good, [withPhotos(8, 0, false)], onReady)).not.toContain("journal_images");
    expect(codes(good, [entry()], onReady)).not.toContain("journal_images");
  });
});

describe("the project image", () => {
  const onReady: ShipContext = { ...ready, uploadsOn: true };
  const item = (project: ShipProject, context: ShipContext) => checkShip(project, [], NOW, context).items.find((i) => i.code.startsWith("cover_"));

  it("is required when uploads are on", () => {
    expect(codes(good, [], { ...onReady, hasCover: false })).toEqual(["cover_required"]);
    expect(item(good, { ...onReady, hasCover: true })?.state).toBe("pass");
  });

  it("only waits while uploads are off or the project is locked", () => {
    expect(item(good, { ...ready, hasCover: false })?.state).toBe("waiting");
    expect(item({ ...good, status: "approved", rejectedAt: NOW }, { ...onReady, hasCover: false })?.state).toBe("waiting");
  });
});

describe("the Hackatime hour", () => {
  it("blocks a software ship under 1 hour of real data", () => {
    expect(codes(good, [], { ...ready, hackatimeSeconds: 3599 })).toEqual(["hackatime_hours"]);
    expect(codes(good, [], { ...ready, hackatimeSeconds: 0 })).toEqual(["hackatime_hours"]);
    expect(codes(good, [], { ...ready, hackatimeSeconds: 3600 })).toEqual([]);
  });

  it("waits without real data, and journal hours don't stand in", () => {
    const result = checkShip(good, [], NOW, { ...ready, hackatimeSeconds: null });
    expect(result.items.find((i) => i.code === "hackatime_waiting")?.state).toBe("waiting");
    expect(codes(good, [entry(5, 600)], { ...ready, hackatimeSeconds: 0 })).toEqual(["hackatime_hours"]);
  });

  it("has no floor for Hardware", () => {
    const result = checkShip({ ...good, track: "Hardware" }, [entry()], NOW, { ...ready, hackatimeSeconds: 0 });
    expect(result.items.some((i) => i.code.startsWith("hackatime_"))).toBe(false);
  });
});

describe("the mailing address", () => {
  it("blocks only on a reported missing address", () => {
    expect(codes(good, [], { ...ready, hasMailingAddress: false })).toEqual(["address_required"]);
    expect(codes(good, [], { ...ready, hasMailingAddress: true })).toEqual([]);
    expect(checkShip(good, [], NOW, { ...ready, hasMailingAddress: null }).items.find((i) => i.code === "address_waiting")?.state).toBe("waiting");
  });
});
