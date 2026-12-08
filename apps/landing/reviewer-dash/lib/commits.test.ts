import { expect, test } from "bun:test";
import { REVIEW_SHIPS } from "@/lib/platform/review";
import { fetchCommits } from "./commits";

test("does not return sample commits in production without the reviewer sample opt-in", async () => {
  const ship = REVIEW_SHIPS.find((row) => row.commits.length > 0 && row.source);
  expect(ship).toBeDefined();
  const repoUrl = ship!.source.startsWith("http") ? ship!.source : `https://${ship!.source}`;
  const testResult = await fetchCommits(repoUrl, undefined, { env: { NODE_ENV: "test" } as NodeJS.ProcessEnv });
  expect(testResult.commits.length).toBeGreaterThan(0);
  const production = await fetchCommits(repoUrl, undefined, { env: { NODE_ENV: "production" } as NodeJS.ProcessEnv });
  expect(production.commits).toEqual([]);
});
