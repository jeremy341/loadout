import { beforeEach, describe, expect, mock, test } from "bun:test";
import * as realDb from "./db";

type Created = { kind: string; slackId: string; text: string; href: string | null; dedupeKey: string };
let queued: Created[] = [];
let title = "Synth";
let handle: string | null = "sam <!channel>";

const client = {
  project: {
    findUnique: async () => ({ seq: 41, title, track: "Hardware", isUpdate: false, resubmitCount: 0, owner: { id: "p-sam", handle, displayName: "Sam Legalname" } }),
  },
  botOutbox: {
    upsert: async ({ create }: { create: Created }) => {
      queued.push(create);
      return { id: "row1" };
    },
  },
};

mock.module("./db", () => ({ ...realDb, db: () => client }));

const { alertShipSubmitted, alertReportFiled } = await import("./team-alerts");

const env = {
  LOADOUT_SHIP_ALERTS: "on",
  LOADOUT_SHIP_ALERT_CHANNEL_ID: "C0123456789",
  LOADOUT_REPORT_ALERTS: "on",
  LOADOUT_REPORT_ALERT_CHANNEL_ID: "C0987654321",
  LOADOUT_REVIEW_HOST: "review.example.test",
};
const now = new Date("2026-12-23T10:00:00Z");

beforeEach(() => {
  queued = [];
  title = "Synth";
  handle = "sam <!channel>";
  process.env.LOADOUT_REVIEW_HOST = env.LOADOUT_REVIEW_HOST;
});

describe("team alerts", () => {
  test("nothing is queued while a switch or channel is unset", async () => {
    await alertShipSubmitted("p1", "submit", now, {});
    await alertShipSubmitted("p1", "submit", now, { ...env, LOADOUT_SHIP_ALERTS: "true" });
    await alertReportFiled({ id: "r1", number: 7, reason: "Safety" }, { ...env, LOADOUT_REPORT_ALERT_CHANNEL_ID: "" });
    expect(queued).toEqual([]);
  });

  test("a ship alert names the title, track and builder, links the desk and carries no Slack syntax", async () => {
    await alertShipSubmitted("p1", "submit", now, env);
    expect(queued).toEqual([{
      kind: "channel-post:ship-alert",
      slackId: "C0123456789",
      text: "New ship: Synth\nTrack: Hardware. Builder: sam ‹!channel›.",
      href: "https://review.example.test/review/41",
      dedupeKey: "channel-post:ship-alert:p1:0:2026-12-23",
    }]);
  });

  test("a builder with no handle is named by id, never by display name", async () => {
    handle = null;
    await alertShipSubmitted("p1", "submit", now, env);
    expect(queued[0]!.text).toBe("New ship: Synth\nTrack: Hardware. Builder: a builder (p-sam).");
    expect(JSON.stringify(queued)).not.toContain("Legalname");
  });

  test("a report alert has the category and the link only, and marks urgent categories", async () => {
    await alertReportFiled({ id: "r1", number: 7, reason: "Safety" }, env);
    await alertReportFiled({ id: "r2", number: 8, reason: "Other" }, env);
    expect(queued.map((row) => row.text)).toEqual([":rotating_light: URGENT report. Category: Safety.", "New report. Category: Other."]);
    expect(queued[0]!.href).toBe("https://review.example.test/reports/7");
  });
});
