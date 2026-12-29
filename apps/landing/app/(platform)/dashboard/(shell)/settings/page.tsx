import type { Metadata } from "next";
import type { KeyRowView, ScopeInfo } from "@/app/_components/platform/ApiKeysSection";
import { SettingsView, type SettingsTabView } from "@/app/_components/platform/SettingsView";
import { API_SCOPES, MAX_ACTIVE_KEYS } from "@/lib/platform/api-keys";
import { isSlackId } from "@/lib/platform/bot/auth";
import { listApiKeys } from "@/lib/platform/api-keys-data";
import { SCOPE_INFO } from "@/lib/platform/api-scope-info";
import { db } from "@/lib/platform/db";
import { erasureGraceDays, erasureJobEnabled } from "@/lib/platform/privacy";
import { erasureStatus } from "@/lib/platform/privacy-data";
import { eligibilityFor } from "@/lib/platform/eligibility-gate";
import { eligibilityMessage } from "@/lib/platform/eligibility";
import { hcaConfig } from "@/lib/platform/hca";
import { switchableKinds } from "@/lib/platform/notifications";
import { getPrefs } from "@/lib/platform/notifications-data";
import { getOwnProfile } from "@/lib/platform/profile-data";
import { parseSettingsTab, type SettingsTab } from "@/lib/platform/settings-tabs";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "Settings - LOADOUT" };

const date = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// Reads only what the open tab shows and hands it to SettingsView, which draws it.
export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireViewer();
  const tab = parseSettingsTab((await searchParams).tab);
  return <SettingsView view={await READ[tab](viewer)} />;
}

type Viewer = Awaited<ReturnType<typeof requireViewer>>;

const READ: Record<SettingsTab, (viewer: Viewer) => Promise<SettingsTabView>> = {
  account: async (viewer) => {
    const [profile, eligibility] = await Promise.all([getOwnProfile(viewer.id), eligibilityFor(viewer)]);
    return { tab: "account", name: viewer.displayName, email: viewer.email, handle: profile?.handle ?? null, eligibility: eligibilityMessage(eligibility), connected: hcaConfig() !== null };
  },
  notifications: async (viewer) => {
    const [prefs, person] = await Promise.all([getPrefs(viewer.id), db().person.findUnique({ where: { id: viewer.id }, select: { slackId: true } })]);
    return { tab: "notifications", initial: prefs, kinds: switchableKinds(viewer.access), linked: isSlackId(person?.slackId) };
  },
  display: async () => ({ tab: "display" }),
  privacy: async (viewer) => {
    const [profile, person, erasure] = await Promise.all([
      getOwnProfile(viewer.id),
      db().person.findUnique({ where: { id: viewer.id }, select: { statsVisible: true } }),
      erasureStatus(viewer.id),
    ]);
    return {
      tab: "privacy",
      statsVisible: person?.statsVisible ?? false,
      handle: profile?.handle ?? "",
      scheduledFor: erasure ? date(erasure.scheduledFor) : null,
      graceDays: erasureGraceDays(),
      deletionRuns: erasureJobEnabled(),
    };
  },
  api: async (viewer) => {
    const all = await listApiKeys(viewer.id, new Date());
    const keys: KeyRowView[] = [
      ...all.filter((k) => k.status === "active"),
      ...all.filter((k) => k.status === "expired"),
      ...all.filter((k) => k.status === "revoked"),
    ].map((k) => ({
      id: k.id,
      name: k.name,
      prefix: k.prefix,
      scopes: k.scopes,
      created: date(k.createdAt),
      lastUsed: k.lastUsedAt ? date(k.lastUsedAt) : "never",
      expires: k.expiresAt ? date(k.expiresAt) : "never",
      state: k.status,
    }));
    const scopes: ScopeInfo[] = API_SCOPES.map((scope) => ({ scope, ...SCOPE_INFO[scope] }));
    return { tab: "api", keys, scopes, activeCount: all.filter((k) => k.status === "active").length, max: MAX_ACTIVE_KEYS };
  },
};
