import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { CommitList } from "@/reviewer-dash/app/_components/CommitList";

const commit = (sha: string, author: string) => ({ sha, short: sha.slice(0, 7), message: "Work", author, date: "2026-12-01T10:00:00Z", url: "https://github.com/a/b/commit/x" });
const result = { provider: "github" as const, repo: "a/b", commits: [commit("a".repeat(40), "sam"), commit("b".repeat(40), "alex")], hasMore: false, error: null };

describe("commit author filter", () => {
  it("is offered on a team ship, with each author once, and says whose time Coded is", () => {
    const html = renderToStaticMarkup(<CommitList result={result} team />);
    expect(html).toContain('aria-label="Commit author"');
    expect(html).toContain(">alex</option><option");
    expect(html).toContain("Team coded");
  });
  it("is left out on a solo ship", () => {
    const html = renderToStaticMarkup(<CommitList result={result} />);
    expect(html).not.toContain("Commit author");
    expect(html).not.toContain("Team coded");
  });
});
