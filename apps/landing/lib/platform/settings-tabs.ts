// The five views of Settings and how the address picks one. Pure: no database, no framework (settings-tabs.test.ts).
//
// API:
//   SETTINGS_TABS                  -> the tabs in order, with their labels
//   parseSettingsTab(raw)          -> "account" | "notifications" | "display" | "privacy" | "api"; anything else is account
//   settingsTabHref(tab)           -> /dashboard/settings, or the same with ?tab=
export const SETTINGS_TABS = [
  { key: "account", label: "Account" },
  { key: "notifications", label: "Notifications" },
  { key: "display", label: "Display" },
  { key: "privacy", label: "Privacy and data" },
  { key: "api", label: "API" },
] as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number]["key"];

const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));

export function parseSettingsTab(raw: string | string[] | undefined): SettingsTab {
  const value = first(raw).trim().toLowerCase();
  return SETTINGS_TABS.find((tab) => tab.key === value)?.key ?? "account";
}

export const settingsTabHref = (tab: SettingsTab): string => (tab === "account" ? "/dashboard/settings" : `/dashboard/settings?tab=${tab}`);
