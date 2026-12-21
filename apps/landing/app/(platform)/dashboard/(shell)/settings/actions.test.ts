import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realApiKeysData from "@/lib/platform/api-keys-data";
import * as realDb from "@/lib/platform/db";
import * as realPrivacyData from "@/lib/platform/privacy-data";
import * as realSession from "@/lib/platform/session";

// A staff member impersonating a builder, even with LOADOUT_IMPERSONATION_WRITES=1, must not make or revoke the builder's API keys
// or schedule their account's deletion. The real requireWritableViewer runs; only the viewer and the writes are fake.
type TestViewer = { id: string; impersonation?: { id: string; actorId: string; actorName: string } };
let viewer: TestViewer = { id: "builder" };
const writes: string[] = [];

mock.module("@/lib/platform/session", () => ({ ...realSession, requireViewer: async () => viewer }));
mock.module("next/cache", () => ({ revalidatePath: () => undefined }));
mock.module("@/lib/platform/api-keys-data", () => ({
  ...realApiKeysData,
  createApiKey: async () => {
    writes.push("create");
    return { ok: true, plaintext: "key", key: {} };
  },
  revokeApiKey: async () => {
    writes.push("revoke");
    return { ok: true };
  },
}));
mock.module("@/lib/platform/privacy-data", () => ({
  ...realPrivacyData,
  requestErasure: async () => {
    writes.push("erase");
    return { ok: true, scheduledFor: new Date("2026-12-30T00:00:00Z") };
  },
}));
mock.module("@/lib/platform/db", () => ({
  ...realDb,
  db: () => ({ person: { findUnique: async () => ({ handle: "builder", email: "b@example.test" }) } }),
}));

const writesBefore = process.env.LOADOUT_IMPERSONATION_WRITES;
afterAll(() => {
  if (writesBefore === undefined) delete process.env.LOADOUT_IMPERSONATION_WRITES;
  else process.env.LOADOUT_IMPERSONATION_WRITES = writesBefore;
  mock.module("@/lib/platform/session", () => realSession);
  mock.module("@/lib/platform/api-keys-data", () => realApiKeysData);
  mock.module("@/lib/platform/privacy-data", () => realPrivacyData);
  mock.module("@/lib/platform/db", () => realDb);
  mock.restore();
});

const { createKey, requestDeletion, revokeKey } = await import("./actions");
const keyInput = { name: "laptop", scopes: ["profile"], expiry: "30" };

describe("Settings keys and deletion", () => {
  beforeEach(() => {
    writes.length = 0;
    process.env.LOADOUT_IMPERSONATION_WRITES = "1";
  });

  test("the builder can make and revoke a key and schedule a deletion", async () => {
    viewer = { id: "builder" };
    expect(await createKey(keyInput)).toEqual({ ok: true, plaintext: "key" });
    expect(await revokeKey("key-1")).toEqual({ ok: true });
    expect((await requestDeletion("builder")).ok).toBe(true);
    expect(writes).toEqual(["create", "revoke", "erase"]);
  });

  test("an impersonating staff member is refused even with impersonation writes on", async () => {
    viewer = { id: "builder", impersonation: { id: "imp", actorId: "staff", actorName: "Staff" } };
    expect((await createKey(keyInput)).ok).toBe(false);
    expect((await revokeKey("key-1")).ok).toBe(false);
    expect((await requestDeletion("builder")).ok).toBe(false);
    expect(writes).toEqual([]);
  });
});
