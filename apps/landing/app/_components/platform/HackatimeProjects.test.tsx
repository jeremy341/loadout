import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { HackatimeProjects } from "./HackatimeProjects";

describe("Hackatime project connection panel", () => {
  test("shows an honest disabled placeholder with no project rows", () => {
    const markup = renderToStaticMarkup(<HackatimeProjects picked={[]} onPick={() => {}} data={{ state: "disabled", hasStoredLink: false }} />);
    expect(markup).toContain("Hackatime is not connected in this staging environment.");
    expect(markup).toContain("Project names and time are not being read.");
    expect(markup).not.toContain("name=\"hackatimeProjectName\"");
  });

  test("keeps stored data removable while the feature is off, without showing project data", () => {
    const markup = renderToStaticMarkup(<HackatimeProjects picked={[]} onPick={() => {}} data={{ state: "disabled", hasStoredLink: true }} />);
    expect(markup).toContain("Hackatime is not connected in this staging environment.");
    expect(markup).toContain("Remove stored Hackatime data");
    expect(markup).not.toContain("name=\"hackatimeProjectName\"");
  });

  test("requires consent before showing an enabled connection action", () => {
    const markup = renderToStaticMarkup(<HackatimeProjects picked={[]} onPick={() => {}} data={{ state: "ready" }} />);
    expect(markup).toContain("daily time spans from the most recent 120 days");
    expect(markup).toContain("totals in Hackatime&#x27;s project-list response are not stored");
    expect(markup).toContain("Reviewers can see the linked projects and tracked time");
    expect(markup).toContain("You can unlink here at any time");
    expect(markup).toContain("disabled=\"\"");
  });

  test("shows linked projects and their current LOADOUT mapping", () => {
    const markup = renderToStaticMarkup(<HackatimeProjects picked={[]} onPick={() => {}} data={{
      state: "linked",
      projects: [{ name: "small-tool", hours: "12.5", mappedProjectTitle: "Utility" }],
      lastError: null,
    }} />);
    expect(markup).toContain("small-tool");
    expect(markup).toContain("12.5 h");
    expect(markup).toContain("Mapped to Utility.");
    expect(markup).toContain("Refresh projects");
    expect(markup).toContain("Unlink Hackatime");
  });

  test("a failed last check shows no hours or project names, and offers Try again", () => {
    const markup = renderToStaticMarkup(<HackatimeProjects picked={[]} onPick={() => {}} data={{
      state: "linked",
      projects: [{ name: "small-tool", hours: "12.5", mappedProjectTitle: null }],
      lastError: "provider-error",
    }} />);
    expect(markup).toContain("The last check did not get an answer.");
    expect(markup).toContain("Try again");
    expect(markup).not.toContain("small-tool");
    expect(markup).not.toContain("12.5");
    expect(markup).not.toContain("name=\"hackatimeProjectName\"");
    expect(markup).toContain("Unlink Hackatime");
  });
});
