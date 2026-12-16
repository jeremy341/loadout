import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ERASURE_DELAY_DAYS } from "@/lib/platform/privacy";
import { PrivacySection } from "./PrivacySection";

// The deletion copy has to match what the erasure code does (lib/platform/privacy-erasure.ts): the wait comes from the configured
// grace period, the ledger and orders are kept with identifying fields cleared, and nothing is promised while the job is off.
const render = (props: { scheduledFor?: string | null; graceDays?: number; deletionRuns?: boolean }) =>
  renderToStaticMarkup(
    <PrivacySection
      statsVisible={false}
      handle="builder"
      scheduledFor={props.scheduledFor ?? null}
      graceDays={props.graceDays ?? ERASURE_DELAY_DAYS}
      deletionRuns={props.deletionRuns ?? true}
    />,
  );

describe("Delete my account copy", () => {
  test("states the configured wait, not a fixed number", () => {
    expect(render({})).toContain(`waits ${ERASURE_DELAY_DAYS} days`);
    expect(render({ graceDays: 21 })).toContain("waits 21 days");
    expect(render({})).not.toContain("7 days");
  });

  test("says the ledger and orders are kept for accounting, not removed", () => {
    const markup = render({});
    expect(markup).toContain("Your Ore ledger and your orders are kept for accounting");
    expect(markup).not.toMatch(/removes[^.]*ledger/);
    expect(markup).not.toMatch(/removes[^.]*orders/);
  });

  test("an open request is called scheduled only while deletion actually runs", () => {
    const running = render({ scheduledFor: "2 Dec 2026", deletionRuns: true });
    expect(running).toContain("Deletion scheduled");
    expect(running).toContain("scheduled to be deleted on 2 Dec 2026");

    const off = render({ scheduledFor: "2 Dec 2026", deletionRuns: false });
    expect(off).not.toContain("Deletion scheduled");
    expect(off).not.toContain("scheduled to be deleted");
    expect(off).toContain("Deletion requested");
    expect(off).toContain("Automatic deletion is not switched on");
  });

  test("before a request, the page says when deletion is not running yet", () => {
    expect(render({ deletionRuns: false })).toContain("Automatic deletion is not switched on");
    expect(render({ deletionRuns: true })).not.toContain("Automatic deletion is not switched on");
  });
});
