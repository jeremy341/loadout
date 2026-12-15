// The bot and the site each keep a copy of the explicit privacy scrub (the bot image copies only apps/bot/src, so it cannot import
// the site's). The site runs it again on what the bot sends, so the two must stay the same: change both in one commit.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

test("the bot's scrub.ts and the site's lib/platform/bot/scrub.ts are the same file", () => {
  const bot = read(join(import.meta.dir, "scrub.ts"));
  const site = read(join(import.meta.dir, "../../../../landing/lib/platform/bot/scrub.ts"));
  expect(bot).toBe(site);
});
