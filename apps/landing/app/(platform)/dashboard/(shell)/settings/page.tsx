import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { DisplayEntry } from "@/app/_components/platform/DisplayEntry";
import { NameForm } from "@/app/_components/platform/NameForm";
import { ApiKeysSection, type KeyRowView, type ScopeInfo } from "@/app/_components/platform/ApiKeysSection";
import { PrivacySection } from "@/app/_components/platform/PrivacySection";
import { API_SCOPES, MAX_ACTIVE_KEYS } from "@/lib/platform/api-keys";
import { listApiKeys } from "@/lib/platform/api-keys-data";
import { db } from "@/lib/platform/db";
import { erasureGraceDays, erasureJobEnabled } from "@/lib/platform/privacy";
import { erasureStatus } from "@/lib/platform/privacy-data";
import { eligibilityFor } from "@/lib/platform/eligibility-gate";
import { eligibilityMessage } from "@/lib/platform/eligibility";
import { hcaConfig } from "@/lib/platform/hca";
import { getOwnProfile } from "@/lib/platform/profile-data";
import { parseSettingsTab, SETTINGS_TABS, settingsTabHref } from "@/lib/platform/settings-tabs";
import { requireViewer } from "@/lib/platform/session";
import { Callout } from "@/components/ui/Callout";
import { DataList, DataRow } from "@/components/ui/Data";
import { PageHeader } from "@/components/ui/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import "@/app/_components/platform/settings-api.css";
import "@/app/_components/platform/filter-rows.css";

export const metadata: Metadata = { title: "Settings - LOADOUT" };

const SCOPE_INFO: Record<string, { label: string; meaning: string }> = {
  profile: { label: "Profile", meaning: "Your name, handle and bio." },
  projects: { label: "Projects", meaning: "Your projects and their status." },
  journal: { label: "Journal", meaning: "Your journal entries." },
  hours: { label: "Hours", meaning: "Your tracked and approved hours." },
  ledger: { label: "Ledger", meaning: "Your Ore balance and what moved it." },
  activity: { label: "Activity", meaning: "Your day by day activity." },
  export: { label: "Export", meaning: "Everything above as one file." },
  stats: { label: "Stats", meaning: "Your totals, levels and streaks." },
};

const date = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireViewer();
  const tab = parseSettingsTab((await searchParams).tab);

  return (
    <div className="sa-page">
      <PageHeader title="Settings" lead="Your account, how LOADOUT looks, your data and your API keys." />
      <div className="pf-rows">
        <Tabs className="sa-tabs pf-section-tabs" label="Settings sections" value={tab} items={SETTINGS_TABS.map((item) => ({ key: item.key, label: item.label, href: settingsTabHref(item.key) }))} />
        <div className="sa-panel">
          {tab === "account" ? <AccountTab viewer={viewer} /> : null}
          {tab === "display" ? <DisplayTab /> : null}
          {tab === "privacy" ? <PrivacyTab viewerId={viewer.id} /> : null}
          {tab === "api" ? <ApiTab viewerId={viewer.id} /> : null}
        </div>
      </div>
    </div>
  );
}

type Viewer = Awaited<ReturnType<typeof requireViewer>>;

// Account: who you are on LOADOUT. The email comes from the sign-in and the name starts there; the handle and bio are edited on the profile.
async function AccountTab({ viewer }: { viewer: Viewer }) {
  const profile = await getOwnProfile(viewer.id);
  const eligibility = await eligibilityFor(viewer);
  const connected = hcaConfig() !== null;
  return (
    <section className="sa-split" aria-labelledby="account-heading">
      <div className="sa-sheet pf-paper">
        <h2 id="account-heading" className="pf-z-heading">Account</h2>
        <DataList className="sa-account">
          <DataRow label="Email">
            {/* A break point after each @, so a narrow line splits the address there and not inside a word. */}
            {viewer.email.split("@").flatMap((part, index) => (index === 0 ? [part] : ["@", <wbr key={index} />, part]))}
          </DataRow>
          <DataRow
            label="Handle"
            action={
              <Link href="/dashboard/profile">{profile?.handle ? "Edit profile" : "Choose one"}</Link>
            }
          >
            {profile?.handle ?? "Not chosen"}
          </DataRow>
          <DataRow label="Eligibility">{eligibilityMessage(eligibility)}</DataRow>
        </DataList>
        <NameForm name={viewer.displayName} />
      </div>
      <div className="sa-sheet sa-aside pf-paper">
        <Image className="pf-z-icon pf-z-ornament" data-size="lg" src="/loadout/sprites/builder.png" alt="" width={32} height={32} unoptimized />
        <p className="sa-hint">Your handle and bio are what other builders see. You change them on your profile.</p>
        {connected ? (
          <p className="sa-hint">
            <a href="/api/auth/hackclub/start">Sign in again with Hack Club Auth</a> to refresh your verification status.
          </p>
        ) : (
          <Callout tone="info" title="Hack Club Auth is not connected">
            Your name and email come from a local test account. Signing in with your Hack Club account is not connected yet.
          </Callout>
        )}
      </div>
    </section>
  );
}

// Display: the preferences live in the Accessibility dialog, which is also in the top bar on every page.
function DisplayTab() {
  return (
    <section className="sa-sheet sa-display pf-paper" aria-labelledby="display-heading">
      <Image className="pf-z-icon pf-z-ornament" data-size="lg" src="/loadout/sprites/gear.png" alt="" width={32} height={32} unoptimized />
      <h2 id="display-heading" className="pf-z-heading">Display</h2>
      <p className="sa-hint">Colour theme, colour vision palettes, reading size and spacing, motion, contrast and effects. They are saved in this browser.</p>
      <div className="sa-row">
        <DisplayEntry />
      </div>
    </section>
  );
}

async function PrivacyTab({ viewerId }: { viewerId: string }) {
  const profile = await getOwnProfile(viewerId);
  const [person, erasure] = await Promise.all([db().person.findUnique({ where: { id: viewerId }, select: { statsVisible: true } }), erasureStatus(viewerId)]);
  return (
    <section aria-labelledby="privacy-heading">
      <h2 id="privacy-heading" className="pf-z-heading">Privacy and data</h2>
      <PrivacySection
        statsVisible={person?.statsVisible ?? false}
        handle={profile?.handle ?? ""}
        scheduledFor={erasure ? date(erasure.scheduledFor) : null}
        graceDays={erasureGraceDays()}
        deletionRuns={erasureJobEnabled()}
      />
    </section>
  );
}

async function ApiTab({ viewerId }: { viewerId: string }) {
  const keyList = await listApiKeys(viewerId, new Date());
  const keys: KeyRowView[] = [
    ...keyList.filter((k) => k.status === "active"),
    ...keyList.filter((k) => k.status === "expired"),
    ...keyList.filter((k) => k.status === "revoked"),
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
  return (
    <section className="sa-api" aria-labelledby="keys-heading">
      <h2 id="keys-heading" className="pf-z-heading">API keys</h2>
      <ApiKeysSection keys={keys} scopes={scopes} activeCount={keyList.filter((k) => k.status === "active").length} max={MAX_ACTIVE_KEYS} />
    </section>
  );
}
