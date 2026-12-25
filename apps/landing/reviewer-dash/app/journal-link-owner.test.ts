import { afterAll, describe, expect, mock, test } from "bun:test";
import * as realGuard from "../lib/guard";

const guard = { ...realGuard };
const asked: unknown[] = [];
mock.module("../lib/guard", () => ({
  ...guard,
  requirePage: async (req: unknown) => {
    asked.push(req);
    throw new Error("refused");
  },
}));
afterAll(() => {
  mock.module("../lib/guard", () => guard);
});

const actions = await import("./actions-review");

describe("journal link actions", () => {
  test("creating, replacing and revoking all ask for an owner", async () => {
    for (const run of [actions.createJournalShareLink, actions.regenerateJournalShareLink, actions.revokeJournalShareLink]) {
      await expect(run(new FormData())).rejects.toThrow("refused");
    }
    expect(asked).toEqual(["owner", "owner", "owner"]);
  });
});
