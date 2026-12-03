import { describe, expect, test } from "bun:test";
import { parseSettingsTab, SETTINGS_TABS, settingsTabHref } from "./settings-tabs";

describe("parseSettingsTab", () => {
  test("each tab is recognised in any case, with spaces around it", () => {
    for (const tab of SETTINGS_TABS) expect(parseSettingsTab(` ${tab.key.toUpperCase()} `)).toBe(tab.key);
  });
  test("the first value wins when the query is repeated", () => {
    expect(parseSettingsTab(["api", "display"])).toBe("api");
  });
  test("a missing, empty or unknown tab is Account", () => {
    for (const raw of [undefined, "", "keys", "privacy-and-data", "<script>"]) expect(parseSettingsTab(raw)).toBe("account");
  });
});

describe("settingsTabHref", () => {
  test("Account has the bare address and the others carry ?tab=", () => {
    expect(settingsTabHref("account")).toBe("/dashboard/settings");
    expect(settingsTabHref("privacy")).toBe("/dashboard/settings?tab=privacy");
  });
});
