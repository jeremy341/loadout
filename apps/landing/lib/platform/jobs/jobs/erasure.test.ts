import { describe, expect, mock, test } from "bun:test";

const NOW = new Date("2026-12-08T12:00:00.000Z");
const due = [{ id: "request-private-id", personId: "person-private-id", status: "requested", requestedAt: new Date("2026-11-24T12:00:00.000Z"), scheduledFor: NOW }];
const { runErasureJob } = await import("./erasure");

describe("erasure job", () => {
  test("does nothing unless the exact enable value is set", async () => {
    const listDue = mock(async () => due);
    const complete = mock(async () => true);

    expect(await runErasureJob(NOW, { env: {}, listDue, complete })).toEqual({ enabled: false, due: 0, completed: 0 });
    expect(listDue).not.toHaveBeenCalled();
    expect(complete).not.toHaveBeenCalled();
    expect(await runErasureJob(NOW, { env: { LOADOUT_ERASURE_JOB_ENABLED: "0" }, listDue, complete })).toEqual({ enabled: false, due: 0, completed: 0 });
  });

  // It is in the crontab, so anything short of the exact value has to leave every account alone.
  test.each([undefined, "", "true", "yes", "on", "01", "11", " 1", "1 "])("stays a no-op with the switch at %p", async (value) => {
    const listDue = mock(async () => due);
    const complete = mock(async () => true);

    expect(await runErasureJob(NOW, { env: { LOADOUT_ERASURE_JOB_ENABLED: value }, listDue, complete })).toEqual({ enabled: false, due: 0, completed: 0 });
    expect(listDue).not.toHaveBeenCalled();
    expect(complete).not.toHaveBeenCalled();
  });

  test("passes the configured grace period and reports counts without identifiers", async () => {
    let graceDays = 0;
    const listDue = async (_now: Date, days: number) => { graceDays = days; return due; };
    const complete = mock(async () => true);

    expect(await runErasureJob(NOW, {
      env: { LOADOUT_ERASURE_JOB_ENABLED: "1", LOADOUT_ERASURE_GRACE_DAYS: "21" },
      listDue,
      complete,
    })).toEqual({ enabled: true, due: 1, completed: 1 });
    expect(graceDays).toBe(21);
    expect(complete).toHaveBeenCalledWith({ requestId: "request-private-id", now: NOW, graceDays: 21 });
  });

  test("runs at most one completion transaction for a person with duplicate due requests", async () => {
    const complete = mock(async () => true);
    const listDue = async () => [due[0], { ...due[0], id: "second-request" }];

    expect(await runErasureJob(NOW, { env: { LOADOUT_ERASURE_JOB_ENABLED: "1" }, listDue, complete })).toEqual({ enabled: true, due: 1, completed: 1 });
    expect(complete).toHaveBeenCalledTimes(1);
  });

  test("keeps failed requests eligible so the next run retries them", async () => {
    let open = true;
    let attempts = 0;
    const listDue = async () => open ? due : [];
    const complete = async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("object store detail");
      open = false;
      return true;
    };

    await expect(runErasureJob(NOW, { env: { LOADOUT_ERASURE_JOB_ENABLED: "1" }, listDue, complete })).rejects.toMatchObject({ name: "ErasureFailed" });
    expect(open).toBe(true);
    expect(await runErasureJob(NOW, { env: { LOADOUT_ERASURE_JOB_ENABLED: "1" }, listDue, complete })).toEqual({ enabled: true, due: 1, completed: 1 });
    expect(attempts).toBe(2);
  });
});
