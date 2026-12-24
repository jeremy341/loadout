import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import type { ComponentProps } from "react";
import * as realNavigation from "next/navigation";
import { renderToStaticMarkup } from "react-dom/server";

import { ReviewClosed } from "../app/_components/ReviewClosed";
import type { JournalRow } from "./db";
import { mayShowBan, mayShowVerdictForm, type GateViewer } from "./reviewGates";

const navigation = { ...realNavigation };

beforeAll(() => {
  mock.module("next/navigation", () => ({ ...navigation, useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
});

afterAll(() => {
  mock.module("next/navigation", () => navigation);
});

const final: GateViewer = { isOwner: false, isReviewer: true, canSecondPass: true };
const owner: GateViewer = { isOwner: true, isReviewer: true, canSecondPass: true };

describe("a ban that would always be refused", () => {
  test("any reviewer proposes one, only an owner gives or confirms one", () => {
    expect(mayShowBan(final, false)).toBe(true);
    expect(mayShowBan(final, true)).toBe(false);
    expect(mayShowBan(owner, true)).toBe(true);
  });

  const form = async (over: { isSuper?: boolean; secondPass?: boolean; proposedBan?: boolean }) => {
    const { ReviewForm } = await import("../app/_components/ReviewForm");
    return renderToStaticMarkup(<ReviewForm projectId={100041} repoUrl={null} demoUrl={null} claimedHours={6.5} track="Tools" {...over} />);
  };

  test("the form leaves the button out in the final stage for a final reviewer", async () => {
    const html = await form({ secondPass: true });
    expect(html).toContain("Approve &amp; credit Ore");
    expect(html).not.toContain("Ban project");
    expect(await form({ secondPass: true, isSuper: true })).toContain("Ban project");
    expect(await form({})).toContain("Propose ban");
  });

  test("approving a proposed ban is offered as overturning it, with no credit promised", async () => {
    const html = await form({ secondPass: true, proposedBan: true });
    expect(html).toContain("Overturn ban");
    expect(html).toContain("Nothing is credited yet.");
    expect(html).not.toContain("Approve &amp; credit Ore");
    expect(html).not.toContain("Approving credits");
  });
});

describe("the reviewer who proposed a ban", () => {
  const proposed = { status: "second_review", isReal: true, isHeld: false, isBanned: false, isOwn: false, isProposedBan: true, secondPassStage: false };

  test("gets no form to decide their own proposal", () => {
    expect(mayShowVerdictForm(final, proposed)).toBe(true);
    expect(mayShowVerdictForm(final, { ...proposed, ownProposal: true })).toBe(false);
  });

  test("is told who has to", () => {
    const props: ComponentProps<typeof ReviewClosed> = { projectId: 100041, status: "second_review", banned: null, held: null, isOwn: false, isReviewer: true, isFinalStage: true, ownProposal: true };
    const html = renderToStaticMarkup(<ReviewClosed {...props} />);
    expect(html).toContain("You proposed this ban.");
    expect(html).not.toContain("Waiting on a final reviewer");
  });
});

describe("setting one journal entry's hours", () => {
  const entry: JournalRow = { id: 501, project_id: 100041, user_id: "clx9q2m4k0001", title: "Sensor loop", content: "Wired it up.", hours: 2.5, approved_hours: 2, deflation_reason: "Idle time", review_action: "partial", created_at: "2026-12-01T10:00:00Z", edited_at: null };
  const journals = async (journalDecisions: boolean) => {
    const { ReviewDetailTabs } = await import("../app/_components/ReviewDetailTabs");
    return renderToStaticMarkup(
      <ReviewDetailTabs
        projectId={100041}
        commits={{ repo: null, commits: [], error: "unsupported", hasMore: false }}
        journals={[entry]}
        contributorNames={{}}
        reviewAudits={[]}
        yswsShips={[]}
        yswsArchiveStatus="unavailable"
        yswsImport={null}
        hackatimeReports={[]}
        lapses={[]}
        repoUrl={null}
        usedAi={false}
        aiNotes={null}
        canViewAiTime={false}
        journalDecisions={journalDecisions}
      />,
    );
  };

  test("is offered only where the entry can be decided, and the decision stays readable without it", async () => {
    expect(await journals(true)).toContain(">Set</button>");
    const readOnly = await journals(false);
    expect(readOnly).not.toContain(">Set</button>");
    expect(readOnly).toContain("2h credited");
  });
});
