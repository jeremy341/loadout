import { describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import * as realActions from "@/reviewer-dash/app/actions";
import { DEFAULT_STAFF_SETTINGS } from "@/reviewer-dash/lib/staffSettings";

mock.module("@/reviewer-dash/app/actions", () => ({ ...realActions, saveStaffSettings: async () => ({ ok: true }) }));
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
