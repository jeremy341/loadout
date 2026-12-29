import { SettingsView, type SettingsTabView } from "@/app/_components/platform/SettingsView";
import { SCOPE_INFO } from "@/lib/platform/api-scope-info";
import { prefsView, switchableKinds } from "@/lib/platform/notifications";
import { PreviewShell } from "./shell";

function SettingsPreview({ view }: Readonly<{ view: SettingsTabView }>) {
  return (
    <PreviewShell current="/dashboard/settings">
      <SettingsView view={view} />
    </PreviewShell>
  );
}

export default function SettingsAccountScreen() {
  return <SettingsPreview view={{ tab: "account", name: "Robin Drill", email: "drillbit@example.com", handle: "drillbit", eligibility: "Your account is eligible.", connected: true }} />;
}

export function SettingsNotificationsScreen() {
  return <SettingsPreview view={{ tab: "notifications", initial: prefsView([{ kind: "follow", enabled: false }]), kinds: switchableKinds(null), linked: true }} />;
}

export function SettingsPrivacyScreen() {
  return <SettingsPreview view={{ tab: "privacy", statsVisible: false, handle: "drillbit", scheduledFor: null, graceDays: 14, deletionRuns: true }} />;
}

export function SettingsApiScreen() {
  return (
    <SettingsPreview
      view={{
        tab: "api",
        activeCount: 1,
        max: 5,
        scopes: Object.entries(SCOPE_INFO).map(([scope, info]) => ({ scope, ...info })),
        keys: [
          { id: "key-1", name: "Laptop script", prefix: "ldk_a1b2", scopes: ["projects", "hours"], created: "3 Dec 2026", lastUsed: "27 Dec 2026", expires: "never", state: "active" },
          { id: "key-2", name: "Old dashboard", prefix: "ldk_c3d4", scopes: ["stats"], created: "8 Nov 2026", lastUsed: "20 Nov 2026", expires: "8 Dec 2026", state: "expired" },
        ],
      }}
    />
  );
}
