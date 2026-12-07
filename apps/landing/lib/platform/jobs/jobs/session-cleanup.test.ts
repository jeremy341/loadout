import { afterAll, describe, expect, mock, test } from "bun:test";
import * as realDb from "../../db";
import * as realSession from "../../session";
import * as realNotifications from "../../notifications-data";
import * as realQa from "../../bot/qa-data";
import * as realMemory from "../../bot/memory-data";
import * as realSummaries from "../../bot/summaries-data";
import * as realOutbox from "../../bot/outbox-data";

const replayDelete = mock(async (args: unknown) => { void args; return { count: 2 }; });
const auditDelete = mock(async (args: unknown) => { void args; return { count: 3 }; });
const purgeExpiredSessions = mock(async (now?: Date) => { void now; return 1; });
const cleanupOldNotifications = mock(async (now?: Date) => { void now; return 4; });
const cleanupBotQa = mock(async (now?: Date) => { void now; return 5; });
const cleanupBotMemory = mock(async (now?: Date) => { void now; return 6; });
const cleanupBotSummaries = mock(async (now?: Date) => { void now; return 7; });
const cleanupBotOutbox = mock(async (now?: Date) => { void now; return 8; });

mock.module("../../db", () => ({ ...realDb, db: () => ({ webhookReplay: { deleteMany: replayDelete }, auditEvent: { deleteMany: auditDelete } }) }));
mock.module("../../session", () => ({ ...realSession, purgeExpiredSessions }));
mock.module("../../notifications-data", () => ({ ...realNotifications, cleanupOldNotifications }));
mock.module("../../bot/qa-data", () => ({ ...realQa, cleanupBotQa }));
mock.module("../../bot/memory-data", () => ({ ...realMemory, cleanupBotMemory }));
mock.module("../../bot/summaries-data", () => ({ ...realSummaries, cleanupBotSummaries }));
mock.module("../../bot/outbox-data", () => ({ ...realOutbox, cleanupBotOutbox }));
afterAll(() => mock.restore());

const { runSessionCleanup } = await import("./session-cleanup");
const now = new Date("2026-12-07T00:00:00.000Z");

async function failureOf(run: Promise<unknown>): Promise<Error> {
  try {
    await run;
  } catch (error) {
    return error as Error;
  }
  throw new Error("the job did not fail");
}

describe("session-cleanup", () => {
  test("runs every sweep with the runner's clock and reports each count", async () => {
    expect(await runSessionCleanup(now)).toEqual({ removed: 1, webhookReplays: 2, notifications: 4, auditEvents: 3, botQa: 5, botMemory: 6, botSummaries: 7, botOutbox: 8 });
    expect(cleanupBotOutbox).toHaveBeenCalledWith(now);
    expect(cleanupBotQa).toHaveBeenCalledWith(now);
    expect(cleanupBotMemory).toHaveBeenCalledWith(now);
    expect(cleanupBotSummaries).toHaveBeenCalledWith(now);
    expect(auditDelete).toHaveBeenCalledWith({ where: { createdAt: { lt: new Date("2025-12-07T00:00:00.000Z") } } });
  });

  test("a failing sweep fails the job naming only the step, and its message does not leak", async () => {
    cleanupBotQa.mockImplementationOnce(async () => { throw new Error("database detail that must not leak"); });
    const error = await failureOf(runSessionCleanup(now));
    expect(error.name).toBe("CleanupFailed:botQa");
    expect(`${error.name} ${error.message}`).not.toContain("database detail");
  });

  test("an early failure still lets the bot sweeps run, and every failed step is named", async () => {
    purgeExpiredSessions.mockImplementationOnce(async () => { throw new Error("down"); });
    cleanupOldNotifications.mockImplementationOnce(async () => { throw new Error("down"); });
    const qa = cleanupBotQa.mock.calls.length;
    expect((await failureOf(runSessionCleanup(now))).name).toBe("CleanupFailed:removed,notifications");
    expect(cleanupBotQa.mock.calls.length).toBe(qa + 1);
  });

  test("a failing bot memory sweep names only that step and does not stop the summary sweep", async () => {
    cleanupBotMemory.mockImplementationOnce(async () => { throw new Error("facts that must not leak"); });
    const summaries = cleanupBotSummaries.mock.calls.length;
    const error = await failureOf(runSessionCleanup(now));
    expect(error.name).toBe("CleanupFailed:botMemory");
    expect(error.message).not.toContain("must not leak");
    expect(cleanupBotSummaries.mock.calls.length).toBe(summaries + 1);
  });
});
