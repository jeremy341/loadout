import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ReviewVerdictBar, UNDO_SECONDS } from "../app/_components/ReviewVerdictBar";

const bar = (undoLeft: number | null) =>
  renderToStaticMarkup(
    <ReviewVerdictBar
      secondPass={false}
      overturn={false}
      canBan
      pendingVerdict={undoLeft === null ? null : "needs_changes"}
      undoLeft={undoLeft}
      undone={false}
      credit="Proposes 3h"
      saveLabel="Draft saved"
      error=""
      errorId="e"
      errorRef={{ current: null }}
      blocked={false}
      rowRef={{ current: null }}
      needs={[{ name: "notes", label: "Additional notes" }]}
      onNeed={() => {}}
      reasonStep={null}
      awayError=""
      onVerdictSelect={() => true}
      onUndo={() => {}}
      onSendNow={() => {}}
    />,
  );

describe("the verdict countdown", () => {
  test("a verdict waits 5 seconds, with Undo, before it is sent", () => {
    expect(UNDO_SECONDS).toBe(5);
  });

  test("offers Undo and Send now only while a verdict is waiting, and announces it", () => {
    const waiting = bar(3);
    expect(waiting).toContain("Sending your verdict in 3s.");
    expect(waiting).toContain("Undo</button>");
    expect(waiting).toContain("Send now</button>");
    expect(waiting).toContain("Press Escape to undo.");
    const idle = bar(null);
    expect(idle).not.toContain("Send now</button>");
    expect(idle).toContain("Draft saved");
  });
});

describe("the quiet verdict bar", () => {
  test("lists what Approve still needs, not while a verdict is waiting, and draws no key hints", () => {
    expect(bar(null)).toContain("Approve still needs");
    expect(bar(null)).toContain("Additional notes</button>");
    expect(bar(3)).not.toContain("Approve still needs");
    expect(bar(null)).not.toContain("<kbd");
  });
});
