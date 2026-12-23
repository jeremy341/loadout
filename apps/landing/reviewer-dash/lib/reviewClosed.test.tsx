import { describe, expect, test } from "bun:test";
import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { ReviewClosed } from "../app/_components/ReviewClosed";
import { mayShowHold, type GateShip, type GateViewer } from "./reviewGates";

const closed = (over: Partial<ComponentProps<typeof ReviewClosed>> = {}) =>
  renderToStaticMarkup(<ReviewClosed projectId={100007} status="shipped" banned={null} held={null} isOwn={false} isReviewer isFinalStage={false} {...over} />);

describe("a ship with no verdict form", () => {
  test("a held ship says it is on hold and by whom, not that it was reviewed", () => {
    for (const isFinalStage of [false, true]) {
      const html = closed({ held: { by: "Ines Caetano (clx9q2m4k0001)" }, isFinalStage, status: isFinalStage ? "second_review" : "shipped" });
      expect(html).toContain("On hold by Ines Caetano.");
      expect(html).not.toContain("Already reviewed");
      expect(html).not.toContain("Waiting on a final reviewer");
    }
  });

  test("a decided ship still says it was reviewed", () => {
    expect(closed({ status: "approved" })).toContain("Already reviewed");
  });
});

describe("offering a hold", () => {
  const reviewer: GateViewer = { isOwner: false, isReviewer: true, canSecondPass: false };
  const ship = (over: Partial<GateShip & { isProjectOwner: boolean }> = {}) => ({ status: "shipped", isReal: true, isHeld: false, isBanned: false, isOwn: false, isProjectOwner: false, ...over });

  test("a waiting ship can be held, by its own owner too", () => {
    for (const status of ["shipped", "second_review", "fraud_review"]) expect(mayShowHold(reviewer, ship({ status }))).toBe(true);
    expect(mayShowHold(reviewer, ship({ isOwn: true, isProjectOwner: true }))).toBe(true);
  });

  test("it is not offered where it would always be refused", () => {
    for (const status of ["approved", "needs_changes", "draft", "rejected"]) expect(mayShowHold(reviewer, ship({ status }))).toBe(false);
    expect(mayShowHold(reviewer, ship({ isOwn: true }))).toBe(false);
    expect(mayShowHold(reviewer, ship({ isBanned: true }))).toBe(false);
    expect(mayShowHold(reviewer, ship({ isHeld: true }))).toBe(false);
    expect(mayShowHold({ ...reviewer, isReviewer: false }, ship())).toBe(false);
  });
});
