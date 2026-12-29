import type { ComponentProps } from "react";
import { settingsTabHref, SETTINGS_TABS } from "@/lib/platform/settings-tabs";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { ApiKeysSection } from "./ApiKeysSection";
import { DisplayEntry } from "./DisplayEntry";
import { NameForm } from "./NameForm";
import { NotificationPrefs } from "./NotificationPrefs";
import { PrivacySection } from "./PrivacySection";
import { SettingRow, SettingRows } from "./SettingRow";
import "./settings-api.css";
import "./filter-rows.css";

type AccountProps = {
  name: string;
  email: string;
  handle: string | null;
  // The one sentence about whether this account can ship.
  eligibility: string;
  // Whether Hack Club Auth is set up on this server.
  connected: boolean;
};

// The open tab and what it shows. The page reads only that tab's data.
export type SettingsTabView =
  | ({ tab: "account" } & AccountProps)
  | ({ tab: "notifications" } & ComponentProps<typeof NotificationPrefs>)
  | { tab: "display" }
  | ({ tab: "privacy" } & ComponentProps<typeof PrivacySection>)
  | ({ tab: "api" } & ComponentProps<typeof ApiKeysSection>);

// Settings as plain props: the page top, five tabs, then the open tab. Account, Notifications, Display and Privacy and data are rows of
// settings in one plate; API is the keys beside the form that makes one. Each tab's name is its own heading, so the h2 is for screen readers only.
export function SettingsView({ view }: Readonly<{ view: SettingsTabView }>) {
  return (
    <div className="sa-page">
      <PageHeader title="Settings" lead="Your account, your Slack messages, how LOADOUT looks, your data and your API keys." />
      <div className="pf-rows">
        <Tabs className="sa-tabs pf-section-tabs" label="Settings sections" value={view.tab} items={SETTINGS_TABS.map((item) => ({ key: item.key, label: item.label, href: settingsTabHref(item.key) }))} />
        <div className="sa-panel">
          {view.tab === "account" ? <AccountTab {...view} /> : null}
          {view.tab === "notifications" ? <NotificationPrefs initial={view.initial} kinds={view.kinds} linked={view.linked} /> : null}
          {view.tab === "display" ? <DisplayTab /> : null}
          {view.tab === "privacy" ? (
            <section aria-labelledby="privacy-heading">
              <h2 id="privacy-heading" className="pf-sr">Privacy and data</h2>
              <PrivacySection statsVisible={view.statsVisible} handle={view.handle} scheduledFor={view.scheduledFor} graceDays={view.graceDays} deletionRuns={view.deletionRuns} />
            </section>
          ) : null}
          {view.tab === "api" ? <ApiKeysSection keys={view.keys} scopes={view.scopes} activeCount={view.activeCount} max={view.max} /> : null}
        </div>
      </div>
    </div>
  );
}

// Account: who you are on LOADOUT. The email comes from the sign-in and the name starts there; the handle and bio are edited on the profile.
function AccountTab({ name, email, handle, eligibility, connected }: Readonly<AccountProps>) {
  return (
    <section aria-labelledby="account-heading">
      <h2 id="account-heading" className="pf-sr">Account</h2>
      <SettingRows className="sa-account">
        <SettingRow title="Name">
          <NameForm name={name} />
        </SettingRow>
        <SettingRow title="Email">
          {/* A break point after each @, so a narrow line splits the address there and not inside a word. */}
          <p>{email.split("@").flatMap((part, index) => (index === 0 ? [part] : ["@", <wbr key={index} />, part]))}</p>
        </SettingRow>
        <SettingRow title="Handle" hint="Your handle and bio are what other builders see. You change them on your profile.">
          <p className="sa-set-line">
            <span>{handle ?? "Not chosen"}</span>
            <Button href="/dashboard/profile">{handle ? "Edit profile" : "Choose one"}</Button>
          </p>
        </SettingRow>
        <SettingRow title="Eligibility">
          <p>{eligibility}</p>
          {connected ? (
            <p className="sa-hint">
              <a href="/api/auth/hackclub/start">Sign in again with Hack Club Auth</a> to refresh your verification status.
            </p>
          ) : (
            <p className="sa-hint">Signing in with a Hack Club account is not connected yet, so your name and email come from a local test account.</p>
          )}
        </SettingRow>
      </SettingRows>
    </section>
  );
}

// Display: the preferences live in the Accessibility dialog.
function DisplayTab() {
  return (
    <section aria-labelledby="display-heading">
      <h2 id="display-heading" className="pf-sr">Display</h2>
      <SettingRows>
        <SettingRow title="Display settings" hint="They are saved in this browser.">
          <p>Colour theme, colour vision palettes, reading size and spacing, motion, contrast and effects.</p>
          <DisplayEntry />
        </SettingRow>
      </SettingRows>
    </section>
  );
}
