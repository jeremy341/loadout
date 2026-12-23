import { describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { ShippedProject } from "@/reviewer-dash/lib/db";

mock.module("next/navigation", () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => "/review" }));

const { ReviewTable, opensRow } = await import("./ReviewTable");

const row = {
  id: 100001,
  user_id: "builder",
  name: "Trace compiler",
  status: "approved",
  track: "Systems",
  project_type: null,
  hours: 1.25,
  shipped_at: "2026-01-02T00:00:00.000Z",
  first_shipped_at: "2026-01-02T00:00:00.000Z",
  reviewed_at: "2026-02-03T00:00:00.000Z",
  users: { id: "builder", display_name: "Builder", slack_id: "builder" },
} as unknown as ShippedProject;

describe("the queue table", () => {
  test("shows the verdict date on the Reviewed tab and a wait in the queue", () => {
    const reviewed = renderToStaticMarkup(<ReviewTable reviewed rows={[row]} handles={new Map()} />);
    expect(reviewed).toContain("Reviewed");
    expect(reviewed).toContain("3 Feb 2026");
    expect(reviewed).not.toContain("Waiting");

    const queue = renderToStaticMarkup(<ReviewTable rows={[row]} handles={new Map()} />);
    expect(queue).toContain("Waiting");
    expect(queue).not.toContain("3 Feb 2026");
  });
});

describe("a click on a queue row", () => {
  const plain = { defaultPrevented: false, button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, target: { closest: () => null } };

  test("opens the ship only when the browser is not already following a link or opening a tab", () => {
    expect(opensRow(plain)).toBe(true);
    for (const key of ["ctrlKey", "metaKey", "shiftKey", "altKey"] as const) expect(opensRow({ ...plain, [key]: true })).toBe(false);
    expect(opensRow({ ...plain, button: 1 })).toBe(false);
    expect(opensRow({ ...plain, target: { closest: (selector: string) => (selector === "a" ? {} : null) } })).toBe(false);
  });
});
