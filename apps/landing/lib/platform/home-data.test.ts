import { describe, expect, test } from "bun:test";
import { newestUnfinished, nextStepFor, towards } from "./home-data";

describe("newestUnfinished", () => {
  const of = (...statuses: string[]) => statuses.map((status, index) => ({ id: String(index), status }));

  test("takes the newest project the builder can still change", () => {
    expect(newestUnfinished(of("approved", "submitted", "logging", "draft"))?.id).toBe("2");
    expect(newestUnfinished(of("needs-changes", "draft"))?.id).toBe("0");
  });

  test("falls back to one that is waiting for a reviewer", () => {
    expect(newestUnfinished(of("approved", "in-review"))?.id).toBe("1");
  });

  test("finds nothing when every project is finished, or there are none", () => {
    expect(newestUnfinished(of("approved", "banned"))).toBeNull();
    expect(newestUnfinished([])).toBeNull();
  });
});

describe("nextStepFor", () => {
  const project = { id: "p1", status: "draft" };

  test("a blocker fixed in the details opens Settings", () => {
    expect(nextStepFor(project, { code: "source_required", message: "Add the source." })).toEqual({
      text: "Add the source.",
      label: "Edit project details",
      href: "/dashboard/projects/p1?tab=settings",
    });
  });

  test("any other blocker opens a new journal entry", () => {
    expect(nextStepFor(project, { code: "lapse_required", message: "Add a Lapse recording." })).toMatchObject({
      label: "New journal entry",
      href: "/dashboard/projects/p1/journal/new",
    });
  });

  test("a blocker a journal entry can't clear opens the project", () => {
    for (const code of ["cover_required", "hackatime_hours", "address_required"] as const) {
      expect(nextStepFor(project, { code, message: "Fix it." })).toEqual({ text: "Fix it.", label: "Open the project", href: "/dashboard/projects/p1" });
    }
  });

  test("a rejected project is not described by the review it was in", () => {
    const step = nextStepFor({ id: "p1", status: "second-pass", rejectedAt: new Date() }, null);
    expect(step.text).toBe("This project was rejected. You can ship it again.");
    expect(step.href).toBe("/dashboard/projects/p1?tab=ship");
  });

  test("with nothing blocking it is ready to ship", () => {
    expect(nextStepFor(project, null)).toMatchObject({ label: "Review and ship", href: "/dashboard/projects/p1/ship" });
  });

  test("a sent-back project opens the ship page", () => {
    expect(nextStepFor({ id: "p1", status: "needs-changes" }, null)).toMatchObject({ label: "See what to change", href: "/dashboard/projects/p1/ship" });
  });

  test("a project with a reviewer only offers to look", () => {
    expect(nextStepFor({ id: "p1", status: "submitted" }, null)).toEqual({
      text: "Your ship is in. A reviewer will pick it up.",
      label: "See where it stands",
      href: "/dashboard/projects/p1?tab=ship",
    });
  });
});

describe("towards", () => {
  test("rounds the percentage down and never passes the ends", () => {
    expect(towards(0, 490)).toEqual({ percent: 0, left: 490 });
    expect(towards(489, 490)).toEqual({ percent: 99, left: 1 });
    expect(towards(900, 490)).toEqual({ percent: 100, left: 0 });
    expect(towards(-20, 100)).toEqual({ percent: 0, left: 120 });
  });
});
