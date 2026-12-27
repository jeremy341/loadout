import { describe, expect, it } from "bun:test";
import { lastApprovalAt, newWorkCheck, secondsSince } from "./sinceApproval";

const check = (humanSeconds: number, aiSeconds: number, people?: unknown[]) => ({ status: "cleared", detail: { humanSeconds, aiSeconds, ...(people ? { people } : {}) } });

describe("since the last approval", () => {
  it("takes the newest approval and no other verdict", () => {
    expect(lastApprovalAt([{ verdict: "approved", created_at: "2026-11-01T10:00:00Z" }, { verdict: "approved", created_at: "2026-11-25T10:00:00Z" }, { verdict: "needs_changes", created_at: "2026-12-01T10:00:00Z" }])).toBe("2026-11-25T10:00:00Z");
    expect(lastApprovalAt([{ verdict: "first_pass_approved", created_at: "2026-11-01T10:00:00Z" }])).toBeNull();
  });
  it("counts the approval day itself as new", () => {
    expect(secondsSince([{ day: "2026-11-24", seconds: 100 }, { day: "2026-11-25", seconds: 20 }, { day: "2026-12-01", seconds: 3 }], "2026-11-25T18:00:00Z")).toBe(23);
  });
  it("takes the earlier check off the new one, person by person", () => {
    const out = newWorkCheck(check(300, 100, [{ personId: "a", humanSeconds: 300, aiSeconds: 100 }]), check(200, 100, [{ personId: "a", humanSeconds: 200, aiSeconds: 100 }]));
    expect(out?.detail).toEqual({ humanSeconds: 100, aiSeconds: 0, people: [{ personId: "a", humanSeconds: 100, aiSeconds: 0 }] });
  });
  it("keeps the figures when the totals went down, and when there is no earlier check", () => {
    expect(newWorkCheck(check(100, 50), check(200, 10))?.detail).toEqual({ humanSeconds: 100, aiSeconds: 50 });
    expect(newWorkCheck(check(100, 50), null)?.detail).toEqual({ humanSeconds: 100, aiSeconds: 50 });
  });
});
