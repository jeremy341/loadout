import { describe, expect, test } from "bun:test";
import { TRACKS } from "./progress";
import {
  approvedHoursFromMinutes,
  canEquipExpedition,
  hoursForStep,
  progressWithEquips,
  stepsFromHours,
  isDone,
  MISSION_STATUSES,
  missionById,
  missionStatus,
  nextAction,
  MISSIONS,
  rewardLine,
  SAMPLE_PROGRESS,
  stepsDone,
  stepsLabel,
  stepState,
  unmetPrerequisites,
  type Mission,
} from "./expeditions";

const mission = (id: string) => missionById(id) as Mission;

describe("fixture", () => {
  test("ten missions with unique ids, covering all four tracks", () => {
    expect(MISSIONS).toHaveLength(10);
    expect(new Set(MISSIONS.map((entry) => entry.id)).size).toBe(MISSIONS.length);
    for (const track of TRACKS) expect(MISSIONS.some((entry) => entry.track === track)).toBe(true);
  });

  test("every prerequisite names a real mission and there is no cycle", () => {
    for (const entry of MISSIONS) {
      for (const id of entry.prerequisites) {
        expect(missionById(id)).not.toBeNull();
        expect(id).not.toBe(entry.id);
      }
    }
    // Following prerequisites from any mission always ends, so the order of the catalog is a valid order of play.
    const seen = new Set<string>();
    for (const entry of MISSIONS) {
      for (const id of entry.prerequisites) expect(seen.has(id)).toBe(true);
      seen.add(entry.id);
    }
  });

  test("every mission has steps, a submission list and a reward", () => {
    for (const entry of MISSIONS) {
      expect(entry.steps.length).toBeGreaterThan(0);
      expect(entry.submission.length).toBeGreaterThan(0);
      expect(entry.reward.ore !== undefined || Boolean(entry.reward.achievement)).toBe(true);
    }
  });

  test("the sample progress only names real missions and never passes the step count", () => {
    for (const [id, done] of Object.entries(SAMPLE_PROGRESS)) {
      expect(done).toBeLessThanOrEqual(mission(id).steps.length);
    }
  });

  test("the sample shows every status", () => {
    const seen = new Set(MISSIONS.map((entry) => missionStatus(entry, SAMPLE_PROGRESS)));
    for (const status of MISSION_STATUSES) expect(seen.has(status)).toBe(true);
  });
});

describe("step progress", () => {
  test("counts the done steps and writes them out", () => {
    expect(stepsDone(mission("profile-it"), SAMPLE_PROGRESS)).toBe(2);
    expect(stepsLabel(mission("profile-it"), SAMPLE_PROGRESS)).toBe("2 of 4 steps");
    expect(stepsLabel(mission("toolmaker"), SAMPLE_PROGRESS)).toBe("0 of 4 steps");
  });

  test("a number outside the range is clamped", () => {
    expect(stepsDone(mission("first-tool"), { "first-tool": 99 })).toBe(5);
    expect(stepsDone(mission("first-tool"), { "first-tool": -3 })).toBe(0);
    expect(stepsDone(mission("first-tool"), { "first-tool": 2.9 })).toBe(2);
  });

  test("a non-finite count is treated as zero, so labels and next actions stay valid", () => {
    // benchmarked has no prerequisite, so nextAction reaches the step lookup a NaN count used to crash.
    const open = mission("benchmarked");
    const bad = { benchmarked: Number.NaN };
    expect(stepsDone(open, bad)).toBe(0);
    expect(stepsLabel(open, bad)).toBe("0 of 4 steps");
    expect(isDone(open, bad)).toBe(false);
    expect(nextAction(open, bad)).toEqual({ kind: "step", number: 1, total: 4, title: "Choose a workload", detail: "Pick a computation you can run many times, such as a sort, a render or an inference.", started: false });
  });

  test("a mission is done when every step is", () => {
    expect(isDone(mission("first-tool"), SAMPLE_PROGRESS)).toBe(true);
    expect(isDone(mission("profile-it"), SAMPLE_PROGRESS)).toBe(false);
  });
});

describe("status and prerequisites", () => {
  test("derives each status from the steps and the prerequisites", () => {
    expect(missionStatus(mission("first-tool"), SAMPLE_PROGRESS)).toBe("done");
    expect(missionStatus(mission("profile-it"), SAMPLE_PROGRESS)).toBe("in-progress");
    expect(missionStatus(mission("toolmaker"), SAMPLE_PROGRESS)).toBe("available");
    expect(missionStatus(mission("bare-metal"), SAMPLE_PROGRESS)).toBe("locked");
  });

  test("a prerequisite that is not finished locks the mission", () => {
    expect(unmetPrerequisites(mission("first-pcb"), SAMPLE_PROGRESS)).toEqual(["first-circuit"]);
    expect(missionStatus(mission("first-pcb"), SAMPLE_PROGRESS)).toBe("locked");
  });

  test("finishing the prerequisite opens the mission", () => {
    const progress = { ...SAMPLE_PROGRESS, "first-circuit": 4 };
    expect(unmetPrerequisites(mission("first-pcb"), progress)).toEqual([]);
    expect(missionStatus(mission("first-pcb"), progress)).toBe("available");
  });

  test("an unknown prerequisite keeps a mission locked", () => {
    const broken: Mission = { ...mission("toolmaker"), prerequisites: ["no-such-mission"] };
    expect(unmetPrerequisites(broken, SAMPLE_PROGRESS, MISSIONS)).toEqual(["no-such-mission"]);
    expect(missionStatus(broken, SAMPLE_PROGRESS, MISSIONS)).toBe("locked");
  });

  test("finished work stays done even if its prerequisite is open", () => {
    const progress = { "first-pcb": 5 };
    expect(missionStatus(mission("first-pcb"), progress)).toBe("done");
  });

  test("steps are done, then one is current, then the rest wait", () => {
    const profile = mission("profile-it");
    expect([0, 1, 2, 3].map((index) => stepState(profile, SAMPLE_PROGRESS, index))).toEqual(["done", "done", "current", "todo"]);
  });

  test("nothing is current while the mission is locked", () => {
    const locked = mission("bare-metal");
    expect([0, 1, 2, 3, 4].map((index) => stepState(locked, SAMPLE_PROGRESS, index))).toEqual(["todo", "todo", "todo", "todo", "todo"]);
  });
});

describe("next action", () => {
  test("points at the step to work on", () => {
    expect(nextAction(mission("profile-it"), SAMPLE_PROGRESS)).toEqual({
      kind: "step",
      number: 3,
      total: 4,
      title: "Find the hot spot",
      detail: "Use a profiler to name the one place most of the time goes.",
      started: true,
    });
  });

  test("an untouched mission starts at step 1", () => {
    const next = nextAction(mission("toolmaker"), SAMPLE_PROGRESS);
    expect(next.kind === "step" && [next.number, next.started]).toEqual([1, false]);
  });

  test("a locked mission names what to finish first, an unknown id by its id", () => {
    expect(nextAction(mission("bare-metal"), SAMPLE_PROGRESS)).toEqual({ kind: "locked", blockers: [{ id: "packet-pusher", name: "Speak a protocol" }] });
    const broken: Mission = { ...mission("toolmaker"), prerequisites: ["no-such-mission"] };
    expect(nextAction(broken, SAMPLE_PROGRESS, MISSIONS)).toEqual({ kind: "locked", blockers: [{ id: "no-such-mission", name: "no-such-mission" }] });
  });

  test("a finished mission has nothing next", () => {
    expect(nextAction(mission("first-tool"), SAMPLE_PROGRESS)).toEqual({ kind: "done" });
  });
});

describe("reward line", () => {
  test("joins Ore and an achievement", () => {
    expect(rewardLine({ ore: 40, achievement: "CLOCKED" })).toBe("40 Ore and CLOCKED");
  });

  test("either part alone, or a plain note when none is set", () => {
    expect(rewardLine({ ore: 30 })).toBe("30 Ore");
    expect(rewardLine({ achievement: "TOOLMAKER" })).toBe("TOOLMAKER");
    expect(rewardLine({})).toBe("No reward set");
  });
});

describe("equipping an expedition", () => {
  const toolmaker = missionById("toolmaker")!; // Tools, 10 hours, 4 steps, needs first-tool (done in the sample)
  const bare = missionById("bare-metal")!; // Systems, locked behind packet-pusher
  const done = missionById("first-tool")!; // Tools, finished in the sample
  const mine = { id: "p1", ownerId: "me", track: "Tools" };
  const base = { viewerId: "me", project: mine, progress: SAMPLE_PROGRESS, onProject: [] as string[], elsewhere: [] as string[] };

  test("approved hours are whole hours from approved minutes", () => {
    expect(approvedHoursFromMinutes(0)).toBe(0);
    expect(approvedHoursFromMinutes(119)).toBe(1);
    expect(approvedHoursFromMinutes(600)).toBe(10);
    expect(approvedHoursFromMinutes(-5)).toBe(0);
    expect(approvedHoursFromMinutes(Number.NaN)).toBe(0);
  });

  test("steps share the mission hours evenly and stop at the last step", () => {
    expect(stepsFromHours(toolmaker, 0)).toBe(0);
    expect(stepsFromHours(toolmaker, 2)).toBe(0);
    expect(stepsFromHours(toolmaker, 3)).toBe(1);
    expect(stepsFromHours(toolmaker, 5)).toBe(2);
    expect(stepsFromHours(toolmaker, 10)).toBe(4);
    expect(stepsFromHours(toolmaker, 400)).toBe(4);
    expect(stepsFromHours(toolmaker, -3)).toBe(0);
  });

  test("the hour mark beside a step is the first whole hour that counts it", () => {
    for (const entry of MISSIONS) {
      entry.steps.forEach((_, index) => {
        const mark = hoursForStep(entry, index + 1);
        expect(stepsFromHours(entry, mark)).toBeGreaterThanOrEqual(index + 1);
        expect(stepsFromHours(entry, mark - 1)).toBeLessThan(index + 1);
      });
    }
    expect([1, 2, 3, 4].map((number) => hoursForStep(toolmaker, number))).toEqual([3, 5, 8, 10]);
  });

  test("an open expedition in the project's track can be equipped by the owner", () => {
    expect(canEquipExpedition({ ...base, mission: toolmaker })).toEqual({ ok: true });
  });

  test("only the owner can equip", () => {
    const verdict = canEquipExpedition({ ...base, mission: toolmaker, project: { ...mine, ownerId: "someone" } });
    expect(verdict).toMatchObject({ ok: false, code: "not-your-project" });
  });

  test("the expedition must be in the project's track", () => {
    expect(canEquipExpedition({ ...base, mission: toolmaker, project: { ...mine, track: "Systems" } })).toMatchObject({ ok: false, code: "wrong-track" });
    expect(canEquipExpedition({ ...base, mission: toolmaker, project: { ...mine, track: null } })).toMatchObject({ ok: false, code: "wrong-track" });
  });

  test("a locked expedition names what to finish first", () => {
    const verdict = canEquipExpedition({ ...base, mission: bare, project: { ...mine, track: "Systems" } });
    expect(verdict).toMatchObject({ ok: false, code: "locked" });
    expect(verdict.ok ? "" : verdict.reason).toContain("Speak a protocol");
  });

  test("a finished expedition cannot be equipped again", () => {
    expect(canEquipExpedition({ ...base, mission: done })).toMatchObject({ ok: false, code: "finished" });
  });

  test("a project carries one unfinished expedition at a time, and finished ones do not block", () => {
    const busy = canEquipExpedition({ ...base, mission: toolmaker, onProject: ["profile-it"] });
    expect(busy).toMatchObject({ ok: false, code: "project-busy" });
    expect(busy.ok ? "" : busy.reason).toContain("Profile before you optimise");
    expect(canEquipExpedition({ ...base, mission: toolmaker, onProject: ["first-tool"] })).toEqual({ ok: true });
  });

  test("the same expedition cannot sit on two projects", () => {
    expect(canEquipExpedition({ ...base, mission: toolmaker, elsewhere: ["toolmaker"] })).toMatchObject({ ok: false, code: "elsewhere" });
  });

  test("an unknown expedition is refused", () => {
    expect(canEquipExpedition({ ...base, mission: null })).toMatchObject({ ok: false, code: "no-expedition" });
  });

  test("progress comes from the equipped project's approved hours, in the right track only", () => {
    const rows = [{ expeditionId: "toolmaker", projectTrack: "Tools", approvedMinutes: 300 }];
    expect(progressWithEquips(SAMPLE_PROGRESS, rows).toolmaker).toBe(2);
    expect(progressWithEquips(SAMPLE_PROGRESS, [{ ...rows[0]!, projectTrack: "Systems" }]).toolmaker).toBeUndefined();
    expect(progressWithEquips(SAMPLE_PROGRESS, [{ ...rows[0]!, approvedMinutes: 59 }]).toolmaker).toBe(0);
    expect(progressWithEquips(SAMPLE_PROGRESS, [{ ...rows[0]!, approvedMinutes: 6000 }]).toolmaker).toBe(4);
  });

  test("equipped hours never lower a number already reached", () => {
    const rows = [{ expeditionId: "profile-it", projectTrack: "Tools", approvedMinutes: 60 }];
    expect(progressWithEquips(SAMPLE_PROGRESS, rows)["profile-it"]).toBe(2);
  });

  test("finishing an equipped expedition opens what it unlocks and stops it being equipped again", () => {
    const progress = progressWithEquips({}, [{ expeditionId: "first-tool", projectTrack: "Tools", approvedMinutes: 360 }]);
    expect(isDone(done, progress)).toBe(true);
    expect(missionStatus(toolmaker, progress)).toBe("available");
    expect(canEquipExpedition({ ...base, progress, mission: done, onProject: ["first-tool"] })).toMatchObject({ ok: false, code: "finished" });
  });

  test("an unknown expedition id in a row is ignored", () => {
    expect(progressWithEquips({}, [{ expeditionId: "nope", projectTrack: "Tools", approvedMinutes: 6000 }])).toEqual({});
  });
});


describe("sample-preview gate", () => {
  test("production hides fixtures unless the explicit preview flag is enabled", async () => {
    const { expeditionsSamplePreviewOn } = await import("./expeditions");

    expect(expeditionsSamplePreviewOn({ NODE_ENV: "production" })).toBe(false);
    expect(expeditionsSamplePreviewOn({ NODE_ENV: "production", NEXT_PUBLIC_LOADOUT_SAMPLE_PREVIEW: "1" })).toBe(true);
  });

  test("non-production keeps the labelled sample preview available", async () => {
    const { expeditionsSamplePreviewOn } = await import("./expeditions");

    expect(expeditionsSamplePreviewOn({ NODE_ENV: "development" })).toBe(true);
    expect(expeditionsSamplePreviewOn({ NODE_ENV: "test", NEXT_PUBLIC_LOADOUT_SAMPLE_PREVIEW: "0" })).toBe(true);
  });
});
