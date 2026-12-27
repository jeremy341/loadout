import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { statusKeyFor } from "@/components/ui/statuses";
import { PARKED_STATUS } from "./review";
import { canonicalStatus, journalLockedText, NOT_SUBMITTABLE_STATUSES, parseStatus, PROJECT_STATUSES, STATUS, statusesIn, WAITING_STATUSES } from "./project-status";
import { isLocked, lockedReason, SHIP_STATUSES } from "./ship";
import { stageView } from "./project-stage";
import { visitorNotice } from "./project-page";

// Project.status is a string column, so there is no Prisma enum to read. The schema's own comment on the column is the list the
// database owner keeps; this test fails when that list and the model disagree in either direction.
function schemaStatuses(): string[] {
  const schema = readFileSync(join(import.meta.dir, "../../prisma/schema.prisma"), "utf8");
  const line = schema.split("\n").find((text) => text.includes("// Ship state (lib/platform/project-status.ts):"));
  if (!line) throw new Error("The Project.status comment in schema.prisma moved: update this test.");
  return line
    .slice(line.indexOf("):") + 2)
    .trim()
    .replace(/\.$/, "")
    .split(",")
    .map((name) => name.trim());
}

describe("the project status model", () => {
  test("a status the schema names is in the model, and the other way round", () => {
    expect([...schemaStatuses()].sort()).toEqual([...PROJECT_STATUSES].sort());
  });

  test("every status has a row, and the rows are only statuses", () => {
    expect(Object.keys(STATUS).sort()).toEqual([...PROJECT_STATUSES].sort());
  });

  test("the review parking status is a status", () => {
    expect(PROJECT_STATUSES).toContain(PARKED_STATUS as never);
  });

  test("the phases partition the statuses", () => {
    const all = [...statusesIn("open"), ...statusesIn("waiting"), ...statusesIn("decided")];
    expect([...all].sort()).toEqual([...PROJECT_STATUSES].sort());
    expect(statusesIn("open")).toEqual(["draft", "logging", "needs-changes"]);
    expect(statusesIn("decided")).toEqual(["approved", "banned"]);
    expect(WAITING_STATUSES).toEqual(["submitted", "in-review", "fraud-review", "second-pass"]);
  });

  test("a parked ship offers no submission", () => {
    expect(NOT_SUBMITTABLE_STATUSES).toContain("fraud-review");
    for (const status of statusesIn("open")) expect(NOT_SUBMITTABLE_STATUSES).not.toContain(status);
  });

  test("parseStatus accepts both spellings and refuses a stranger", () => {
    expect(parseStatus(" In_Review ")).toBe("in-review");
    expect(parseStatus("fraud_review")).toBe("fraud-review");
    expect(parseStatus("weird")).toBeNull();
    expect(canonicalStatus(" Needs_Changes ")).toBe("needs-changes");
  });

  test("every status reads sensibly wherever a builder or visitor meets it", () => {
    expect([...SHIP_STATUSES]).toEqual([...PROJECT_STATUSES]);
    for (const status of PROJECT_STATUSES) {
      expect(statusKeyFor(status)).not.toBeNull();
      expect(lockedReason(status) === null).toBe(!isLocked(status));
      const view = stageView(status);
      expect(view.note).toBe(STATUS[status].line);
      if (STATUS[status].step !== null) expect(view.steps.findIndex((step) => step.state === "active")).toBe(STATUS[status].step);
      if (STATUS[status].phase !== "decided") expect(visitorNotice(status) !== null || status === "approved").toBe(true);
    }
  });
});

describe("a rejected project", () => {
  test("is shown as rejected, with no word of a review still going on", () => {
    const view = stageView("rejected");
    expect(view.outcome).toBe("rejected");
    expect(view.note).toBe("This ship was rejected. You can ship it again.");
    expect(journalLockedText(true)).toContain("rejected");
    expect(journalLockedText(true)).not.toContain("is submitted");
    expect(journalLockedText(false)).toContain("This project is submitted");
  });
});
