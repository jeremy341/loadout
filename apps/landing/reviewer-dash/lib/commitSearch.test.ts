import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";

import { CommitList } from "../app/_components/CommitList";
import { attachCommitEvidence } from "./commitEvidence";
import { fetchCommits, type Commit, type CommitResult } from "./commits";
import { appendCommits, commitPage, githubFindUrl, MAX_LOADED_COMMITS, searchCommits } from "./commitSearch";

const commit = (sha: string, message: string, author = "sam", coAuthors?: string[]): Commit => ({
  sha,
  message,
  author,
  date: "2026-12-01T10:00:00Z",
  url: `https://github.com/o/r/commit/${sha}`,
  ...(coAuthors ? { coAuthors } : {}),
});

const list = [commit("abc1234def", "Add parser"), commit("fff0000aaa", "Fix parser tests", "Ada"), commit("1234abc999", "Docs", "sam", ["Grace"])];

describe("searching commits", () => {
  const found = (query: string) => searchCommits(list, query).map((c) => c.message);

  test("by message, author, co-author, in any case, every word matching", () => {
    expect(found("PARSER")).toEqual(["Add parser", "Fix parser tests"]);
    expect(found("parser ada")).toEqual(["Fix parser tests"]);
    expect(found("grace")).toEqual(["Docs"]);
    expect(found("  ")).toHaveLength(3);
  });

  test("by short or full SHA, from its start only", () => {
    expect(found("ABC1")).toEqual(["Add parser"]);
    expect(found("fff0000aaa")).toEqual(["Fix parser tests"]);
    expect(found("0000aaa")).toEqual([]);
    expect(found("abc")).toEqual([]);
  });
});

test("pages clamp at both ends", () => {
  expect(commitPage(25, 9)).toEqual({ page: 2, pages: 3, from: 21, to: 25 });
  expect(commitPage(0, -1)).toEqual({ page: 0, pages: 1, from: 0, to: 0 });
});

test("a later read adds no repeats and stops at the cap", () => {
  expect(appendCommits(list, [list[2]!, commit("eeee", "New")])).toHaveLength(4);
  const many = Array.from({ length: MAX_LOADED_COMMITS + 5 }, (_, i) => commit(`s${i}`, "x"));
  expect(appendCommits([], many)).toHaveLength(MAX_LOADED_COMMITS);
});

test("GitHub links: the commit for a SHA, the repository's commit search otherwise", () => {
  expect(githubFindUrl("o/r", "abc1234")).toEqual({ href: "https://github.com/o/r/commit/abc1234", sha: true });
  expect(githubFindUrl("o/r", "fix bug").href).toBe("https://github.com/search?q=repo%3Ao%2Fr%20fix%20bug&type=commits");
});

describe("the GitHub read", () => {
  const env = { NODE_ENV: "production" } as NodeJS.ProcessEnv;

  test("asks how many commits there are when there is more than one page", async () => {
    const seen: string[] = [];
    const fake = async (url: string) => {
      seen.push(url);
      const last = url.endsWith("per_page=1") ? 4210 : 43;
      return new Response("[]", { headers: { link: `<${url}&page=2>; rel="next", <https://api.github.com/x?per_page=1&page=${last}>; rel="last"` } });
    };
    const result = await fetchCommits("https://github.com/o/r", undefined, { env, fetch: fake });
    expect(result.total).toBe(4210);
    expect(seen).toHaveLength(2);
  });

  test("reads nothing past the cap", async () => {
    const fake = async () => {
      throw new Error("no request expected");
    };
    const result = await fetchCommits("https://github.com/o/r", 100, { env, fetch: fake, page: 4 });
    expect(result).toMatchObject({ error: null, commits: [], hasMore: false });
  });
});

describe("the list", () => {
  const html = (result: CommitResult) => renderToStaticMarkup(createElement(CommitList, { result, projectId: 100001 }));
  const hundred = Array.from({ length: 100 }, (_, i) => commit(`sha${i}`, `Change ${i}`));
  const base: CommitResult = { repo: "o/r", commits: hundred, error: null, provider: "github", host: "github.com", hasMore: true };

  test("a large repository shows bounded pages, the total, what search covers and where the rest is", () => {
    const out = html({ ...base, total: 4210 });
    expect(out).toContain("Page 1 of 30 · 1 to 10 of 300 commits");
    expect(out).toContain("Searches the newest 100 of 4,210 commits only");
    expect(out).toContain('href="https://github.com/o/r/commits"');
    expect(out).not.toContain("Load 100 more");
  });

  test("an unknown total says so", () => {
    const out = html(base);
    expect(out).toContain("Page 1 of 10 or more");
    expect(out).toContain("Load 100 more");
  });
});

describe("tracked time never just disappears", () => {
  const html = (commits: Commit[]) => renderToStaticMarkup(createElement(CommitList, { result: { repo: "o/r", commits, error: null } }));

  test("the column stays, a measured zero reads 0m and anything else gives its reason", () => {
    const out = html([
      { ...commit("a1", "Zero"), tracked: 0 },
      { ...commit("b2", "Unread"), trackedNote: "couldn't read" },
    ]);
    expect(out).toContain(">Coded</th>");
    expect(out).toContain("0m coded");
    expect(out).toContain("couldn&#x27;t read");
    expect(html([commit("c3", "Bare")])).toContain("not read here");
  });

  test("a sample ship says so", async () => {
    const result = await attachCommitEvidence({ repo: "o/r", commits: [commit("d4", "x")], error: null }, 1);
    expect(result.commits[0]!.trackedNote).toBe("sample ship");
  });
});
