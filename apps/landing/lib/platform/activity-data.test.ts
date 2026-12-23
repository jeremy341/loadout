import { afterAll, expect, mock, test } from "bun:test";

const now = new Date("2026-12-19T12:00:00.000Z");
const rows = [
  {
    id: "public-entry",
    title: "Public work",
    hours: 2,
    createdAt: new Date("2026-12-18T12:00:00.000Z"),
    projectId: "public-project",
    project: { title: "Public project", status: "draft" },
  },
  {
    id: "banned-entry",
    title: "Banned work",
    hours: 3,
    createdAt: new Date("2026-12-18T12:00:00.000Z"),
    projectId: "banned-project",
    project: { title: "Banned project", status: "banned" },
  },
];

mock.module("./db", () => ({ db: () => ({ journalEntry: { findMany: async () => rows } }) }));

const { activityModeForProfile, listActivity } = await import("./activity-data");

afterAll(() => mock.restore());

test("a visitor's profile activity hides entries from banned projects", async () => {
  const activity = await listActivity("person-1", now, activityModeForProfile(false));

  expect(activity.entries).toHaveLength(1);
  expect(activity.entries[0]?.hours).toBe(2);
  expect(activity.recent.map((entry) => entry.projectTitle)).toEqual(["Public project"]);
});

test("the owner's profile activity includes their entries from banned projects", async () => {
  const activity = await listActivity("person-1", now, activityModeForProfile(true));

  expect(activity.entries).toHaveLength(2);
  expect(activity.recent.map((entry) => entry.projectTitle)).toEqual(["Public project", "Banned project"]);
});
