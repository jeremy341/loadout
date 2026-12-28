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
      aiUseCategories={[]}
      aiEstimatedPercent={null}
      aiGeneratedDescription={null}
      doneHref="/dashboard/projects/project-1"
      base="/dashboard/projects/project-1"
      repoUrl={null}
      estimate={{ minutes: 60, ore: 10 }}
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

const update = { code: "update_minimum", label: "At least 5 new hours", state: "fail", message: "You need 0.5 hours more." } as const;
const done = { code: "track_required", label: "Track picked", state: "pass", message: "" } as const;
const tick = { code: "attestation_required", label: "Not school work and not paid Hack Club work", state: "fail", message: "Confirm this." } as const;
const draft = (items: Parameters<typeof ShipPanel>[0]["items"], triggerReason: string | null) =>
  renderToStaticMarkup(
    <ShipPanel
      projectId="project-1"
      projectTitle="Project"
      track="Tools"
      capabilityStatement={null}
      aiUseCategories={[]}
      aiEstimatedPercent={null}
      aiGeneratedDescription={null}
      doneHref="/dashboard/projects/project-1#ship"
      base="/dashboard/projects/project-1"
      repoUrl={null}
      estimate={{ minutes: 270, ore: 45 }}
      status="draft"
      items={items}
      triggerReason={triggerReason}
      needsNote
      reviewNote={null}
      isUpdate
    />,
  );

test("a draft shows the missing check with its fix link, folds the rest, and says at the button why it is off", () => {
  const markup = draft([update, done, tick], update.message);
  expect(markup).toContain('href="/dashboard/projects/project-1/journal/new"');
  expect(markup).toMatch(/<summary>1 check passed<\/summary>/);
  expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>Review submission<\/button>/);
  expect(markup).toContain("1 check left");
  expect(markup).toContain("45 Ore");
  // The confirmation is a field on this page, not a row in the list.
  expect(markup).not.toContain('data-code="attestation_required"');
});

test("with nothing missing the button is on, and the questions about generated work wait for an answer that needs them", () => {
  const markup = draft([done, tick], null);
  expect(markup).toContain("Nothing missing");
  expect(markup).not.toMatch(/disabled=""[^>]*>Review submission/);
  expect(markup).toContain("How did you use AI?");
  expect(markup).not.toContain("Describe what AI generated");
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
