import { expect, test } from "bun:test";
import type { Db } from "./db";
import { createDbSite, type PlatformViews } from "./store";

test("the bot's data access passes a reply's Slack time on to the site with the ack", async () => {
  const acks: unknown[][] = [];
  const platform = { ackOutbox: async (...args: unknown[]) => void acks.push(args) } as unknown as PlatformViews;
  const site = createDbSite({ db: {} as Db, platform, admins: [] });
  await site.ackOutbox("o1", "1700000000.000100");
  expect(acks).toEqual([["o1", "1700000000.000100"]]);
});
