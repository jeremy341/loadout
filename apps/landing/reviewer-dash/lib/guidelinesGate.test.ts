// The guidelines gate for a real account (not one of the seeded test logins): acknowledging is saved against the person and the gate
// then lets them through. Only the sign-in and the database reads are stood in.
import { afterAll, describe, expect, mock, test } from "bun:test";
import * as realPlatformDb from "@/lib/platform/db";
import * as realRecords from "@/lib/platform/records-data";
import * as realSession from "@/lib/platform/session";

const real = { db: { ...realPlatformDb }, records: { ...realRecords }, session: { ...realSession } };
const acks: { personId: string; version: string }[] = [];
const viewer = { id: "cm-real-reviewer", email: "jane@example.org", displayName: "Jane Doe", roles: ["reviewer"], access: { isOwner: false, canSecondPass: false, reviewQueues: "both" } };

mock.module("@/lib/platform/session", () => ({ ...realSession, readViewer: async () => viewer }));
mock.module("@/lib/platform/db", () => ({ ...realPlatformDb, databaseConfigured: () => true, db: () => ({ guidelinesAck: { count: async () => 1 } }) }));
mock.module("@/lib/platform/records-data", () => ({
  ...realRecords,
  guidelinesAcknowledged: async (personId: string) => acks.filter((row) => row.personId === personId).map((row) => row.version),
  acknowledgeGuidelines: async (personId: string, version: string) => void acks.push({ personId, version }),
}));

afterAll(() => {
  mock.module("@/lib/platform/session", () => real.session);
  mock.module("@/lib/platform/db", () => real.db);
  mock.module("@/lib/platform/records-data", () => real.records);
  mock.restore();
});

const { ackGuidelines, getGuidelinesAck } = await import("./sample/records");
const { sessionFor } = await import("./session");

describe("guidelines for a real account", () => {
  test("acknowledging is saved against the person and read back", async () => {
    const { slackId } = sessionFor(viewer as never);
    expect(await getGuidelinesAck(slackId)).toBeNull();
    await ackGuidelines(slackId, 1);
    expect(acks).toEqual([{ personId: "cm-real-reviewer", version: "1" }]);
    expect(await getGuidelinesAck(slackId)).toBe(1);
  });

  test("an id that is not the signed-in person's is refused", async () => {
    expect(await getGuidelinesAck("cm-someone-else")).toBeNull();
    await expect(ackGuidelines("cm-someone-else", 1)).rejects.toThrow("Sign in again");
  });
});
