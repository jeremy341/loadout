import { expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { TAKE_BACK_FINAL_MESSAGE, takeBackIsFinal } from "@/lib/platform/submission-deadline";

const realNavigation = await import("next/navigation");
mock.module("next/navigation", () => ({ ...realNavigation, useRouter: () => ({ refresh: () => {}, push: () => {} }) }));

const { ShipPanel } = await import("./ShipPanel");

const submitted = (held: boolean, takeBackFinal = false) =>
  renderToStaticMarkup(
    <ShipPanel
      projectId="project-1"
      projectTitle="Project"
      track="Tools"
      capabilityStatement={null}
      researchMode={null}
      aiUseCategories={[]}
      aiEstimatedPercent={null}
      aiGeneratedDescription={null}
      doneHref="/dashboard/projects/project-1"
      status="submitted"
      held={held}
      takeBackFinal={takeBackFinal}
      items={[]}
      triggerReason={null}
      needsNote={false}
      reviewNote={null}
      isUpdate={false}
    />,
  );

test("a held ship says so and offers no way to take it back", () => {
  const markup = submitted(true);
  expect(markup).toContain("on hold");
  expect(markup).not.toContain("Take it back");
});

test("a submitted ship that is not held can be taken back", () => {
  const markup = submitted(false);
  expect(markup).toContain("Take it back");
  expect(markup).not.toContain("on hold");
});

test("when taking it back is for good, the builder reads that and must tick before the button does anything", () => {
  const markup = submitted(false, true);
  expect(markup).toContain(renderToStaticMarkup(<>{TAKE_BACK_FINAL_MESSAGE}</>));
  expect(markup).toMatch(/<input[^>]*required=""[^>]*name="confirmFinal"|<input[^>]*name="confirmFinal"[^>]*required=""/);
  expect(markup).not.toContain("take it back to edit it");

  const ordinary = submitted(false);
  expect(ordinary).not.toContain("confirmFinal");
  expect(ordinary).not.toContain("Submissions have closed");
});

test("only a first submission after the deadline, with no extension running, is taken back for good", () => {
  const deadline = new Date("2027-01-31T23:59:00Z");
  const after = new Date("2027-02-01T12:00:00Z");
  const first = { reshippedAt: null, deadlineExtendedUntil: null };
  expect(takeBackIsFinal(first, after, deadline)).toBe(true);
  expect(takeBackIsFinal(first, new Date("2027-01-31T12:00:00Z"), deadline)).toBe(false);
  expect(takeBackIsFinal(first, after, null)).toBe(false);
  expect(takeBackIsFinal({ ...first, deadlineExtendedUntil: new Date("2027-02-02T00:00:00Z") }, after, deadline)).toBe(false);
  expect(takeBackIsFinal({ ...first, reshippedAt: deadline }, after, deadline)).toBe(false);
});
