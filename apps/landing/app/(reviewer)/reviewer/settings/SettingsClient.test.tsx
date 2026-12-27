import { describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import * as realNavigation from "next/navigation";
import * as realActions from "@/reviewer-dash/app/actions";
import { DEFAULT_STAFF_SETTINGS } from "@/reviewer-dash/lib/staffSettings";

mock.module("@/reviewer-dash/app/actions", () => ({ ...realActions, saveStaffSettings: async () => ({ ok: true }) }));
// A static render has no app router to hand to useRouter.
mock.module("next/navigation", () => ({ ...realNavigation, useRouter: () => ({ refresh: () => {} }) }));
const { default: SettingsClient } = await import("./SettingsClient");

const page = (kept: boolean, durable: boolean) =>
  renderToStaticMarkup(
    <SettingsClient initial={DEFAULT_STAFF_SETTINGS} account={{ name: "Reviewer", slackId: "reviewer" }} canEditReviewMacros flags={null} kept={kept} durable={durable} />,
  );

describe("the settings save line", () => {
  test("says where a change is kept", () => {
    expect(page(true, true)).toContain("Changes are saved to your account.");
    expect(page(true, false)).toContain("Kept for this server run only.");
    expect(page(false, false)).toContain("Not stored yet.");
  });
});

describe("the settings layout", () => {
  const render = (flags: Parameters<typeof SettingsClient>[0]["flags"], canEditReviewMacros: boolean) =>
    renderToStaticMarkup(
      <SettingsClient initial={DEFAULT_STAFF_SETTINGS} account={{ name: "Reviewer", slackId: null }} canEditReviewMacros={canEditReviewMacros} flags={flags} kept durable />,
    );

  test("puts every everyday control on one page", () => {
    const html = render(null, true);
    for (const label of ["Theme", "Compact mode", "Review sound", "Confetti", "Show name to the builder", "Notify on resubmit", "Account"]) expect(html).toContain(label);
    expect(html).toContain('id="review"');
    expect(html).toContain("Custom review macros");
  });

  test("shows the flags to owners only", () => {
    expect(render(null, true)).not.toContain("Feature flags");
    expect(render([{ name: "shop-ordering", description: "Real shop ordering", enabled: false, updatedAt: null, known: true }], true)).toContain("Feature flags");
  });

  test("keeps the review deep link without macros", () => {
    const html = render(null, false);
    expect(html).toContain('id="review"');
    expect(html).not.toContain("Custom review macros");
  });
});
