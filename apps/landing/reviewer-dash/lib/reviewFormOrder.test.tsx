import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import * as realNavigation from "next/navigation";
import { renderToStaticMarkup } from "react-dom/server";

const navigation = { ...realNavigation };

beforeAll(() => {
  mock.module("next/navigation", () => ({ ...navigation, useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
});

afterAll(() => {
  mock.module("next/navigation", () => navigation);
});

describe("the verdict form on a short screen", () => {
  test("hours, then the audit notes, then the note to the builder with its guidance", async () => {
    const { ReviewForm } = await import("../app/_components/ReviewForm");
    const html = renderToStaticMarkup(<ReviewForm projectId={100041} repoUrl="https://github.com/rui/loop" demoUrl={null} claimedHours={6.5} track="Tools" />);
    const box = html.indexOf('name="note"');
    expect(box).toBeGreaterThan(-1);
    expect(box).toBeLessThan(html.indexOf("Required. Be friendly and specific"));
    expect(html.indexOf('name="approvedHours"')).toBeLessThan(html.indexOf('name="technicalFeatures"'));
    expect(html.indexOf('name="notes"')).toBeLessThan(box);
    expect(html).toContain('aria-describedby="review-note-hint"');
    expect(html).toContain('id="review-note-hint"');
    expect(html).not.toContain(">Verdict</p>");
  });

  test("states the credit once, folds the options and offers no change reason before Request changes", async () => {
    const { ReviewForm } = await import("../app/_components/ReviewForm");
    const html = renderToStaticMarkup(<ReviewForm projectId={100041} repoUrl={null} demoUrl={null} claimedHours={6.5} track="Tools" />);
    expect(html.split(" Ore").length).toBe(2);
    expect(html).not.toContain("Track XP");
    expect(html).not.toContain("Submission details");
    expect(html).not.toContain("Reason for requesting changes");
    expect(html).toContain('name="changeReason"');
    expect(html).toContain("<summary>Options</summary>");
    expect(html).toContain('name="revealName"');
  });
});
