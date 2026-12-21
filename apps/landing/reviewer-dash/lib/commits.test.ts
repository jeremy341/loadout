import { describe, expect, test } from "bun:test";
import { REVIEW_SHIPS } from "@/lib/platform/review";
import { coAuthorsOf, fetchCommitDiff, fetchCommits, fetchReadme } from "./commits";

test("does not return sample commits in production without the reviewer sample opt-in", async () => {
  const ship = REVIEW_SHIPS.find((row) => row.commits.length > 0 && row.source);
  expect(ship).toBeDefined();
  const repoUrl = ship!.source.startsWith("http") ? ship!.source : `https://${ship!.source}`;
  const testResult = await fetchCommits(repoUrl, undefined, { env: { NODE_ENV: "test" } as NodeJS.ProcessEnv });
  expect(testResult.commits.length).toBeGreaterThan(0);
  const production = await fetchCommits(repoUrl, undefined, { env: { NODE_ENV: "production" } as NodeJS.ProcessEnv });
  expect(production.commits).toEqual([]);
});

describe("real ships on GitHub", () => {
  const env = { NODE_ENV: "production" } as NodeJS.ProcessEnv;
  const json = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" }, ...init });

  test("reads the commit list, marks AI-signed commits and names co-authors", async () => {
    const seen: string[] = [];
    const fake = async (url: string) => {
      seen.push(url);
      return json([
        { sha: "a".repeat(40), html_url: "https://github.com/o/r/commit/a", author: { login: "builder" }, commit: { message: "Add parser\n\nCo-authored-by: Claude <noreply@anthropic.com>", author: { name: "B", email: "b@x.test", date: "2026-12-01T10:00:00Z" } } },
        { sha: "b".repeat(40), html_url: "https://github.com/o/r/commit/b", author: { login: "builder" }, commit: { message: "Fix tests\n\nCo-authored-by: Sam Lee <sam@x.test>", author: { name: "B", email: "b@x.test", date: "2026-12-02T10:00:00Z" } } },
      ]);
    };
    const result = await fetchCommits("https://github.com/o/r", 50, { env, fetch: fake, page: 2 });
    expect(seen).toEqual(["https://api.github.com/repos/o/r/commits?per_page=50&page=2"]);
    expect(result.error).toBeNull();
    expect(result.commits.map((c) => [c.message, c.ai ?? false, c.coAuthors])).toEqual([
      ["Add parser", true, ["Claude"]],
      ["Fix tests", false, ["Sam Lee"]],
    ]);
  });

  test("a rate limit and a missing repo are named, not shown as no commits", async () => {
    const limited = async () => new Response("", { status: 403, headers: { "x-ratelimit-remaining": "0" } });
    expect((await fetchCommits("https://github.com/o/r", 50, { env, fetch: limited })).error).toBe("rate_limited");
    const missing = async () => new Response("", { status: 404 });
    expect((await fetchCommits("https://github.com/o/r", 50, { env, fetch: missing })).error).toBe("not_found");
  });

  test("another host is not read", async () => {
    const fake = async () => {
      throw new Error("no request expected");
    };
    expect((await fetchCommits("https://gitlab.com/o/r", 50, { env, fetch: fake })).error).toBe("unsupported");
  });

  test("a commit's diff and the README come from GitHub too", async () => {
    const diff = await fetchCommitDiff("https://github.com/o/r", "a".repeat(40), {
      env,
      fetch: async () => json({ files: [{ filename: "src/a.ts", status: "added", additions: 3, deletions: 0, patch: "+x" }] }),
    });
    expect(diff).toMatchObject({ error: null, files: [{ path: "src/a.ts", additions: 3, patch: "+x" }] });
    const readme = await fetchReadme("https://github.com/o/r", { env, fetch: async () => new Response("# Hello") });
    expect(readme).toMatchObject({ kind: "markdown", content: "# Hello", error: null });
  });
});

test("coAuthorsOf keeps names and drops addresses", () => {
  expect(coAuthorsOf("x\n\nCo-authored-by: Ada <a@x.test>\nco-authored-by: Ada <a@x.test>\nCo-Authored-By: GitHub Copilot")).toEqual(["Ada", "GitHub Copilot"]);
});
