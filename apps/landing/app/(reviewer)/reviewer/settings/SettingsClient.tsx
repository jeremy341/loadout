"use client";

import { useEffect, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { saveStaffSettings } from "@/reviewer-dash/app/actions";
import { ReviewMacroEditor } from "@/reviewer-dash/app/_components/ReviewMacroEditor";
import { Card, CountBadge, DescriptionList, Details, Mono } from "@/reviewer-dash/app/_ui/ui";
import FlagsSection from "./FlagsSection";
import type { FlagRow } from "./flag-rows";
import {
  THEME_INFO,
  THEMES,
  type StaffSettings,
} from "@/reviewer-dash/lib/staffSettings";

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="hc-setting-row cursor-pointer">
      <span className="min-w-0">
        <span className="block font-bold">{label}</span>
        {hint && <span className="hc-caption block text-xs">{hint}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        className="hc-switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

// The settings page: the everyday switches in two columns, the rarely used things in folds. A change applies at once and is saved
// to the person's account. A preview with no database keeps it for the server run only, or not at all, and the line at the top
// says which.
export default function SettingsClient({
  initial,
  account,
  canEditReviewMacros,
  flags,
  kept,
  durable,
}: {
  initial: StaffSettings;
  account: { name: string; slackId: string | null };
  canEditReviewMacros: boolean;
  // The feature flags, for owners; null for everyone else, who then get no Flags fold.
  flags: FlagRow[] | null;
  // False when a save is refused (production with no database): the page then says so up front.
  kept: boolean;
  // True when a save reaches the database, so it survives a restart.
  durable: boolean;
}) {
  const router = useRouter();
  const [settings, setSettings] = useState(initial);
  const [linked, setLinked] = useState("");
  const [failed, setFailed] = useState(false);
  const [saving, startSaving] = useTransition();

  // #review / #flags / #account deep-link to a fold and open it.
  useEffect(() => {
    setLinked(window.location.hash.slice(1));
  }, []);

  // The top bar's light or dark switch changes a fixed theme while this page is open. Follow it, or the next change here would
  // save the old theme back over it.
  useEffect(() => {
    const root = document.documentElement;
    const watch = new MutationObserver(() => {
      const shown = root.dataset.theme;
      if (shown !== "light" && shown !== "dark") return;
      setSettings((current) => (current.theme === "system" || current.theme === shown ? current : { ...current, theme: shown }));
    });
    watch.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => watch.disconnect();
  }, []);

  function update(patch: Partial<StaffSettings>) {
    const next = { ...settings, ...patch };
    setSettings(next);
    // Apply right away; the server renders the same attributes on the next load.
    const el = document.documentElement;
    // "System" is the site's own light or dark, as ThemeBridge maps it.
    el.dataset.theme = next.theme === "system" ? (el.dataset.displayTheme === "light" ? "light" : "dark") : next.theme;
    el.dataset.font = next.font;
    el.dataset.monoFont = next.monoFont;
    el.dataset.density = next.compact ? "compact" : "normal";
    startSaving(async () => {
      try {
        const result = await saveStaffSettings(next);
        setFailed(!result.ok);
        // The reviewer layout holds its own copy (theme switch, sound, confetti, compact). Reload it, or it applies, and can
        // save back, the old one.
        if (result.ok) router.refresh();
      } catch {
        setFailed(true);
      }
    });
  }

  let status = durable ? "Changes are saved to your account." : kept ? "Kept for this server run only." : "Not stored yet. Changes apply until you reload.";
  if (saving) status = "Saving...";
  else if (failed && kept) status = "Couldn't keep that. It will reset when you reload.";

  return (
    <div className="flex flex-col gap-3">
      <p className="hc-save-status" role="status" data-tone={failed && !saving ? "danger" : undefined}>
        {status}
      </p>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
        <Card>
          <h2 className="hc-heading mb-1 text-base">Display</h2>
          <div className="hc-setting-row flex-wrap">
            <span id="settings-theme" className="font-bold">Theme</span>
            <div className="st-themes" role="group" aria-labelledby="settings-theme">
              {THEMES.map((theme) => {
                const info = THEME_INFO[theme];
                return (
                  <button
                    key={theme}
                    type="button"
                    className="st-theme"
                    title={info.note}
                    aria-pressed={settings.theme === theme}
                    onClick={() => update({ theme })}
                  >
                    <span
                      className="st-swatch"
                      data-split={theme === "system" || undefined}
                      style={{ "--p-bg": info.preview.bg, "--p-surface": info.preview.surface } as CSSProperties}
                      aria-hidden
                    />
                    {info.label}
                  </button>
                );
              })}
            </div>
          </div>
          <Toggle label="Compact mode" hint="Tighter tables and cards." checked={settings.compact} onChange={(compact) => update({ compact })} />
          <h3 className="hc-caption mt-3 text-xs">After you approve</h3>
          <Toggle label="Review sound" checked={settings.sound} onChange={(sound) => update({ sound })} />
          <Toggle label="Confetti" checked={settings.confetti} onChange={(confetti) => update({ confetti })} />
        </Card>

        <div id={canEditReviewMacros ? undefined : "review"} className="st-anchor">
          <Card>
            <h2 className="hc-heading mb-1 text-base">Verdict form defaults</h2>
            <Toggle
              label="Show name to the builder"
              hint={'Otherwise messages say "the review team".'}
              checked={settings.reviewRevealName}
              onChange={(reviewRevealName) => update({ reviewRevealName })}
            />
            <Toggle
              label="Notify on resubmit"
              hint="When a ship you sent back is sent again."
              checked={settings.reviewNotifyOnResubmit}
              onChange={(reviewNotifyOnResubmit) => update({ reviewNotifyOnResubmit })}
            />
          </Card>
        </div>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
      {canEditReviewMacros && (
        <div id="review" className="st-anchor st-macros">
          <Card>
            <h2 className="hc-heading mb-3 text-base">
              Custom review macros <CountBadge>{settings.reviewMacros.length}</CountBadge>
            </h2>
            {kept ? (
              <ReviewMacroEditor
                macros={settings.reviewMacros}
                onChange={(reviewMacros) => {
                  setSettings((current) => ({
                    ...current,
                    reviewMacros,
                    reviewMacroPromptDismissed: current.reviewMacroPromptDismissed || reviewMacros.length > 0,
                  }));
                  router.refresh();
                }}
              />
            ) : (
              <p className="text-sm">Custom macros cannot be saved here: no database is connected.</p>
            )}
          </Card>
        </div>
      )}

      {flags && (
        <div id="flags" className="st-anchor">
          <FlagsSection flags={flags} open={linked === "flags"} />
        </div>
      )}

      <div id="account" className="st-anchor">
        <Details open={linked === "account"} summary="Account">
          <DescriptionList
            items={[
              ["Name", account.name],
              ...(account.slackId ? [["Handle", <Mono key="handle">{account.slackId}</Mono>] as [string, ReactNode]] : []),
            ]}
          />
          <p className="hc-caption mt-2 text-xs">Your role comes from the team list. Ask an owner if it looks wrong.</p>
        </Details>
      </div>
        </div>
      </div>
    </div>
  );
}
