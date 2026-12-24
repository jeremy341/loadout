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
  test("the note box comes first and its guidance follows it, still tied to the box", async () => {
    const { ReviewForm } = await import("../app/_components/ReviewForm");
    const html = renderToStaticMarkup(<ReviewForm projectId={100041} repoUrl="https://github.com/rui/loop" demoUrl={null} claimedHours={6.5} track="Tools" />);
    const box = html.indexOf('name="note"');
    expect(box).toBeGreaterThan(-1);
    expect(box).toBeLessThan(html.indexOf("Required. Be friendly and specific"));
    expect(box).toBeLessThan(html.indexOf('name="approvedHours"'));
    expect(html).toContain('aria-describedby="review-note-hint"');
    expect(html).toContain('id="review-note-hint"');
    expect(html).not.toContain(">Verdict</p>");
  });
});
