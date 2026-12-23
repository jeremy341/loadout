import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { AiTimePanel } from "../app/_components/AiTimePanel";
import type { Commit, CommitResult } from "./commits";

const commit = (sha: string, ai = false): Commit => ({ sha, message: "Add the sensor loop", author: "rui", date: "2026-12-01T10:00:00Z", url: "https://github.com/rui/loop", ai });
const read = (over: Partial<CommitResult>): CommitResult => ({ repo: "rui/loop", commits: [], error: null, hasMore: false, ...over });
const panel = (result: CommitResult, over: { usedAi?: boolean; noDeclaration?: boolean } = {}) =>
  renderToStaticMarkup(<AiTimePanel result={result} usedAi={over.usedAi ?? false} aiNotes={null} noDeclaration={over.noDeclaration} />);

describe("the AI-signed commit check", () => {
  test("a repository that could not be read is not run, with no count and no clean result", () => {
    for (const error of ["unsupported", "not_found", "rate_limited", "forbidden", "fetch_failed"]) {
      const html = panel(read({ error }));
      expect(html).toContain("Not run");
      expect(html).toContain("The commits could not be read");
      expect(html).not.toContain("No AI-signed commits");
      expect(html).not.toContain("(0)");
    }
  });

  test("a repository with no commits is not run either", () => {
    const html = panel(read({}));
    expect(html).toContain("The repository has no commits to read");
    expect(html).not.toContain("No AI-signed commits");
  });

  test("a first page of a longer history is only partly checked", () => {
    const html = panel(read({ commits: [commit("a1b2c3d4")], hasMore: true }));
    expect(html).toContain("Partly checked: only the newest 1 commits were read");
    expect(html).toContain("None in the commits read");
    expect(html).not.toContain("No AI-signed commits");
  });

  test("a whole history with nothing signed still says so", () => {
    const html = panel(read({ commits: [commit("a1b2c3d4")] }));
    expect(html).toContain("No AI-signed commits");
    expect(html).not.toContain("Not run");
    expect(html).not.toContain("Partly checked");
  });
});

describe("the AI declaration", () => {
  test("a ship with no answer says none was supplied", () => {
    const html = panel(read({ commits: [commit("a1b2c3d4")] }), { noDeclaration: true });
    expect(html).toContain("No AI declaration was supplied with this ship.");
    expect(html).not.toContain("did not declare AI use");
  });

  test("a declared answer of no AI reads as before", () => {
    expect(panel(read({ commits: [commit("a1b2c3d4")] }))).toContain("The builder did not declare AI use.");
  });
});
