import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { STATUS_LABEL } from "../app/_ui/ui";
import { CommitList } from "../app/_components/CommitList";
import { ReviewVerdictBar } from "../app/_components/ReviewVerdictBar";

describe("queue wording", () => {
  test("a ship nobody has opened reads as waiting, not as in review", () => {
    expect(STATUS_LABEL.shipped).toBe("Awaiting review");
  });
});

describe("the commit rate limit message", () => {
  test("names the variable the desk really reads", () => {
    const html = renderToStaticMarkup(
      <CommitList result={{ commits: [], error: "rate_limited", host: "GitHub", repo: "a/b", provider: "github", hasMore: false } as never} projectId={1} />,
    );
    expect(html).toContain("LOADOUT_GITHUB_TOKEN");
  });
});

describe("the jump to verdict target", () => {
  test("is on the verdict bar", () => {
    const html = renderToStaticMarkup(
      <ReviewVerdictBar secondPass={false} overturn={false} canBan pendingVerdict={null} undoLeft={null} undone={false} credit="" saveLabel="" error="" errorId="e"
        errorRef={{ current: null }} blocked={false} rowRef={{ current: null }} needs={[]} onNeed={() => {}} reasonStep={null} awayError="" onVerdictSelect={() => true} onUndo={() => {}} onSendNow={() => {}} />,
    );
    expect(html).toContain('id="verdict"');
  });
});
