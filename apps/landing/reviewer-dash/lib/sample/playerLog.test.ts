// A builder's moderation log names whoever recorded each warning, never a fixture staff handle.
import { afterAll, expect, mock, test } from "bun:test";
import * as realLive from "./people-live";
import * as realModeration from "./moderation";

const real = { live: { ...realLive }, moderation: { ...realModeration } };
const user = { id: "cm-builder", display_name: "Sam Field", real_name: "", slack_id: null, created_at: "2026-12-01T00:00:00.000Z" };

mock.module("./people-live", () => ({ ...realLive, liveAccount: async () => user, liveProjectsByOwner: async () => new Map() }));
mock.module("./moderation", () => ({
  ...realModeration,
  moderationForPlayer: async () => ({
    bans: [],
    actions: [],
    proposals: [],
    violations: [{ id: 1, user_id: user.id, kind: "Kindness", content: "A warning.", issued_by: "Jane Doe", created_at: "2026-12-02T00:00:00.000Z" }],
  }),
}));

afterAll(() => {
  mock.module("./people-live", () => real.live);
  mock.module("./moderation", () => real.moderation);
  mock.restore();
});

test("a database warning is attributed to who recorded it", async () => {
  const { getPlayer } = await import("./people");
  const data = await getPlayer("cm-builder");
  expect(data?.actions.map((action) => action.actor)).toEqual(["Jane Doe"]);
});
