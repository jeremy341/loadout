import { describe, expect, mock, test } from "bun:test";
import * as realDb from "./db";
import * as realNotices from "./notices";

const told: unknown[][] = [];
mock.module("./db", () => ({ ...realDb, db: () => ({ person: { findMany: async () => [{ id: "owner1" }] } }) }));
mock.module("./notices", () => ({ ...realNotices, tellMany: async (...args: unknown[]) => void told.push(args) }));

const { tellOwnersPostFailed } = await import("./verdict-alerts");

describe("tellOwnersPostFailed", () => {
  test("tells the owners with the failure code, once per post", async () => {
    process.env.LOADOUT_OWNER_EMAILS = "owner@example.test";
    await tellOwnersPostFailed({ key: "k1", code: "not_in_channel", href: "/dashboard/explore/p1" });
    expect(told).toHaveLength(1);
    const [ids, kind, notice, key] = told[0] as [string[], string, { body: string }, string];
    expect([ids, kind, key]).toEqual([["owner1"], "team-message", "verdict-post-failed:k1"]);
    expect(notice.body).toContain("not_in_channel");
  });
});
