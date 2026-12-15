"use client";

import { useEffect, useState, useTransition, type CSSProperties } from "react";
import Icon from "@hackclub/icons";
import { saveStaffSettings } from "@/reviewer-dash/app/actions";
import { ReviewMacroEditor } from "@/reviewer-dash/app/_components/ReviewMacroEditor";
import { Card, DescriptionList, Mono } from "@/reviewer-dash/app/_ui/ui";
import FlagsSection from "./FlagsSection";
import type { FlagRow } from "./flag-rows";
import {
  ACCENTS,
  THEME_INFO,
  THEMES,
  type StaffSettings,
  type Theme,
} from "@/reviewer-dash/lib/staffSettings";

const SECTIONS = [
  { id: "appearance", label: "Appearance", glyph: "photo" },
  { id: "review", label: "Review", glyph: "checkmark" },
  { id: "flags", label: "Flags", glyph: "flag" },
  { id: "account", label: "Account", glyph: "person" },
] as const;
type Section = (typeof SECTIONS)[number]["id"];

const ACCENT_LABEL: Record<(typeof ACCENTS)[number], string> = {
  theme: "Match theme",
  red: "Red",
  orange: "Orange",
  green: "Green",
  cyan: "Cyan",
  blue: "Blue",
  purple: "Purple",
};

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="hc-setting-row cursor-pointer">
      <span className="min-w-0">
        <span className="block font-bold">{label}</span>
        <span className="hc-caption block text-sm">{hint}</span>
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

function ThemeCard({ theme, selected, onPick }: { theme: Theme; selected: boolean; onPick: () => void }) {
  const info = THEME_INFO[theme];
  const vars = {
    "--p-bg": info.preview.bg,
    "--p-surface": info.preview.surface,
    "--p-text": info.preview.text,
    "--p-primary": info.preview.primary,
  } as CSSProperties;
  return (
    <button type="button" className="hc-theme-card" aria-pressed={selected} onClick={onPick}>
      <span className="hc-theme-preview" style={vars} aria-hidden>
        <span className="hc-theme-preview-title" />
        <span className="hc-theme-preview-panel">
          <span className="hc-theme-preview-dot" />
          <span className="hc-theme-preview-line" />
        </span>
      </span>
      <span className="flex items-center justify-between gap-2 px-1">
        <span className="min-w-0">
          <span className="block truncate text-sm font-bold">{info.label}</span>
          <span className="hc-caption block truncate text-xs">{info.note}</span>
        </span>
        {selected && <Icon glyph="checkmark" size={20} aria-hidden />}
      </span>
    </button>
  );
}

// The settings page: a sidebar of sections. A change applies at once and is kept for this handle until the server restarts (sample data).
export default function SettingsClient({
  initial,
  account,
  canEditReviewMacros,
  flags,
  kept,
}: {
  initial: StaffSettings;
  account: { name: string; slackId: string };
  canEditReviewMacros: boolean;
  // The feature flags, for owners; null for everyone else, who then get no Flags section.
  flags: FlagRow[] | null;
  // False when a save is refused (production, where staff settings are not stored yet): the page then says so up front.
  kept: boolean;
}) {
  const [settings, setSettings] = useState(initial);
  const [section, setSection] = useState<Section>("appearance");
  const [failed, setFailed] = useState(false);
  const [saving, startSaving] = useTransition();
  // The Flags section exists for owners only (the page sends null to everyone else).
  const hasFlags = flags !== null;
  const sections = SECTIONS.filter((s) => s.id !== "flags" || hasFlags);

  // #review / #account deep-link straight to a section.
  useEffect(() => {
    const fromHash = window.location.hash.slice(1);
    if (SECTIONS.some((s) => s.id === fromHash && (s.id !== "flags" || hasFlags))) setSection(fromHash as Section);
  }, [hasFlags]);

  function pick(next: Section) {
    setSection(next);
    window.history.replaceState(null, "", `#${next}`);
  }

  function update(patch: Partial<StaffSettings>) {
    const next = { ...settings, ...patch };
    setSettings(next);
    // Apply right away; the server renders the same attributes on the next load.
    const el = document.documentElement;
    el.dataset.theme = next.theme;
    el.dataset.accent = next.accent;
    el.dataset.font = next.font;
    el.dataset.monoFont = next.monoFont;
    el.dataset.density = next.compact ? "compact" : "normal";
    startSaving(async () => {
      try {
        const result = await saveStaffSettings(next);
        setFailed(!result.ok);
      } catch {
        setFailed(true);
      }
    });
  }

  let status = kept ? "Kept for this server run only." : "Not stored yet. Changes apply until you reload.";
  if (saving) status = "Saving...";
  else if (failed && kept) status = "Couldn't keep that. It will reset when you reload.";

  return (
    <div className="hc-settings-layout">
      <nav className="hc-settings-nav" aria-label="Settings sections">
        {sections.map((s) => (
          <button
            key={s.id}
            type="button"
            className="hc-settings-nav-item"
            aria-current={section === s.id ? "page" : undefined}
            onClick={() => pick(s.id)}
          >
            <Icon glyph={s.glyph} size={20} aria-hidden />
            {s.label}
          </button>
        ))}
      </nav>

      <div className="flex min-w-0 flex-col gap-4">
        {section === "appearance" && (
          <>
            <Card>
              <h2 className="hc-heading text-base">Theme</h2>
              <p className="hc-caption mt-1 mb-4 text-sm">The whole reviewer site switches as soon as you pick one.</p>
              <div className="hc-theme-grid">
                {THEMES.map((theme) => (
                  <ThemeCard
                    key={theme}
                    theme={theme}
                    selected={settings.theme === theme}
                    onPick={() => update({ theme })}
                  />
                ))}
              </div>
            </Card>

            <Card>
              <h2 className="hc-heading text-base">Accent color</h2>
              <p className="hc-caption mt-1 mb-4 text-sm">
                Buttons, links and highlights. Match theme uses the theme&apos;s own color.
              </p>
              <div className="flex flex-wrap gap-2">
                {ACCENTS.map((accent) => (
                  <button
                    key={accent}
                    type="button"
                    className="hc-swatch"
                    data-accent={accent}
                    aria-pressed={settings.accent === accent}
                    aria-label={ACCENT_LABEL[accent]}
                    title={ACCENT_LABEL[accent]}
                    onClick={() => update({ accent })}
                  />
                ))}
              </div>
            </Card>

            <Card>
              <div className="flex flex-col">
                <Toggle
                  label="Compact mode"
                  hint="Tighter tables and smaller text, to fit more on screen."
                  checked={settings.compact}
                  onChange={(compact) => update({ compact })}
                />
              </div>
            </Card>
          </>
        )}

        {section === "review" && (
          <>
            <Card>
              <h2 className="hc-heading text-base">Review defaults</h2>
              <p className="hc-caption mt-1 mb-4 text-sm">
                Default checkboxes on the verdict form when you review a project.
              </p>
              <div className="flex flex-col">
                <Toggle
                  label="Show name to the builder"
                  hint="Include your name in decision messages by default instead of sending them as &quot;the review team&quot;."
                  checked={settings.reviewRevealName}
                  onChange={(reviewRevealName) => update({ reviewRevealName })}
                />
                <Toggle
                  label="Notify on resubmit"
                  hint="Default to being notified when a ship you requested changes on is sent again."
                  checked={settings.reviewNotifyOnResubmit}
                  onChange={(reviewNotifyOnResubmit) => update({ reviewNotifyOnResubmit })}
                />
              </div>
            </Card>

            {canEditReviewMacros && (
              <Card>
                <h2 className="hc-heading text-base">Custom review macros</h2>
                <p className="hc-caption mt-1 mb-4 text-sm">
                  Set up your personal /shortcuts for notes to builders. You can edit them here anytime.
                </p>
                <ReviewMacroEditor
                  macros={settings.reviewMacros}
                  onChange={(reviewMacros) => setSettings((current) => ({
                    ...current,
                    reviewMacros,
                    reviewMacroPromptDismissed: current.reviewMacroPromptDismissed || reviewMacros.length > 0,
                  }))}
                />
              </Card>
            )}

            <Card>
              <h2 className="hc-heading text-base">After a review</h2>
              <div className="mt-2 flex flex-col">
                <Toggle
                  label="Review sound"
                  hint="A short sound after you submit a review."
                  checked={settings.sound}
                  onChange={(sound) => update({ sound })}
                />
                <Toggle
                  label="Confetti"
                  hint="Confetti after you submit a review."
                  checked={settings.confetti}
                  onChange={(confetti) => update({ confetti })}
                />
              </div>
            </Card>
          </>
        )}

        {section === "flags" && flags && <FlagsSection flags={flags} />}

        {section === "account" && (
          <Card>
            <h2 className="hc-heading mb-3 text-base">Signed in as</h2>
            <DescriptionList
              items={[
                ["Name", account.name],
                ["Handle", <Mono key="handle">{account.slackId}</Mono>],
              ]}
            />
            <p className="hc-caption mt-3 text-sm">
              Your role comes from the team list, not from here. Ask an owner if it looks wrong.
            </p>
          </Card>
        )}

        {section !== "account" && section !== "flags" && (
          <p className="hc-save-status" data-tone={failed && !saving ? "danger" : undefined}>
            {status}
          </p>
        )}
      </div>
    </div>
  );
}
