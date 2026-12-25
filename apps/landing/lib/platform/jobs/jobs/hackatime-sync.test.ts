import { describe, expect, test } from "bun:test";
import { runHackatimeSync } from "./hackatime-sync";

const NOW = new Date("2026-12-25T12:00:00.000Z");
const ok = { ok: true as const, days: 1, flagged: 0 };

describe("the Hackatime sync job", () => {
  // The list is oldest link first, so an account that always throws would otherwise stop everyone linked after it, every run.
  test("one person's sync throwing does not stop the people after them, and the run is recorded as failed", async () => {
    const tried: string[] = [];
    const run = runHackatimeSync(NOW, {
      list: async () => ["a", "b", "c"],
      sync: async (personId) => {
        tried.push(personId);
        if (personId === "a") throw new Error("transaction timeout");
        return ok;
      },
      pauseMs: 0,
    });
    await expect(run).rejects.toMatchObject({ name: "HackatimeSyncFailed" });
    expect(tried).toEqual(["a", "b", "c"]);
  });

  test("a failure Hackatime reports is counted, and the run is not an error", async () => {
    const summary = await runHackatimeSync(NOW, {
      list: async () => ["a", "b"],
      sync: async (personId) => (personId === "a" ? { ok: false, code: "network" } : ok),
      pauseMs: 0,
    });
    expect(summary).toEqual({ linked: 2, synced: 1, failed: 1, flagged: 0, failures: { network: 1 } });
  });
});
