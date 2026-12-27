import { describe, expect, test } from "bun:test";
import { isJobName, JOBS, JOB_NAMES } from "./registry";

describe("the job registry", () => {
  test("holds exactly the scheduled jobs", () => {
    expect([...JOB_NAMES]).toEqual([
      "hackatime-sync",
      "stats-snapshot",
      "queue-health",
      "review-assignments",
      "session-cleanup",
      "sponsor-cleanup",
      "rate-limit-cleanup",
      "erasure",
      "fraud-precheck",
      "fraud-robert-sync",
      "auto-tidy",
      "airbridge-sync",
    ]);
  });

  test("every job has a description and a run function", () => {
    for (const name of JOB_NAMES) {
      expect(typeof JOBS[name].description).toBe("string");
      expect(JOBS[name].description.trim().length).toBeGreaterThan(0);
      expect(typeof JOBS[name].run).toBe("function");
    }
  });

  test("isJobName admits the registered names and refuses everything else", () => {
    for (const name of JOB_NAMES) expect(isJobName(name)).toBe(true);
    expect(isJobName("")).toBe(false);
    expect(isJobName("hasOwnProperty")).toBe(false);
    expect(isJobName("../registry")).toBe(false);
    expect(isJobName("Hackatime-Sync")).toBe(false);
  });

  test("registers both scheduled fraud jobs with operator descriptions", () => {
    for (const name of ["fraud-precheck", "fraud-robert-sync"] as const) {
      expect(JOBS[name].description).toContain("configur");
      expect(typeof JOBS[name].run).toBe("function");
    }
  });

  test("records disabled fraud services as successful skips without contacting providers", async () => {
    const names = ["LOADOUT_PRECHECK", "LOADOUT_FRAUDY_KEY", "LOADOUT_TELESCREEN_URL", "LOADOUT_TELESCREEN_KEY"] as const;
    const previous = names.map((name) => [name, process.env[name]] as const);
    process.env.LOADOUT_PRECHECK = "off";
    delete process.env.LOADOUT_FRAUDY_KEY;
    delete process.env.LOADOUT_TELESCREEN_URL;
    delete process.env.LOADOUT_TELESCREEN_KEY;
    try {
      const now = new Date("2026-12-08T12:00:00Z");
      expect(await JOBS["fraud-precheck"].run(now)).toEqual({
        precheck: { status: "skipped: not configured" },
        fraudy: { status: "skipped: not configured" },
      });
      expect(await JOBS["fraud-robert-sync"].run(now)).toEqual({ status: "skipped: not configured" });
    } finally {
      for (const [name, value] of previous) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  });
});
