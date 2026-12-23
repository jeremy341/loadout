import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { ReviewDetailTabs } from "../app/_components/ReviewDetailTabs";
import { yswsShipsForReview, type ReviewArchiveStatus } from "./ysws";

function screen(status: ReviewArchiveStatus) {
  return renderToStaticMarkup(
    <ReviewDetailTabs
      projectId={100001}
      commits={{ commits: [], hasMore: false, repo: null, error: null }}
      journals={[]}
      contributorNames={{}}
      reviewAudits={[]}
      yswsShips={[]}
      yswsArchiveStatus={status}
      yswsImport={null}
      hackatimeReports={[]}
      lapses={[]}
      repoUrl={null}
      usedAi={false}
      aiNotes={null}
      canViewAiTime={false}
    />,
  );
}

describe("the other-programs check", () => {
  test("no archive is connected, so the lookup never reports a finished check", async () => {
    const lookup = await yswsShipsForReview("U1", "https://github.com/a/b", null);
    expect(lookup).toEqual({ status: "not_connected", ships: [] });
  });

  test("an unconnected archive reads as not run, with no clean result", () => {
    const html = screen("not_connected");
    expect(html).toContain("Not run: no archive of other programs is connected");
    expect(html).not.toContain("No sign it was double-dipped");
    expect(html).not.toContain("No other YSWS ships");
  });

  test("a finished lookup with nothing found still says so", () => {
    expect(screen("ready")).toContain("No sign it was double-dipped");
  });
});
