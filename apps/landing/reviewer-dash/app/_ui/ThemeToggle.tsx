"use client";

import { useState } from "react";
import { useDisplayPreferences } from "@/app/_components/display-preferences";
import { fadeTheme } from "@/app/_components/fade-theme";
import { saveStaffSettings } from "@/reviewer-dash/app/actions";
import type { StaffSettings } from "@/reviewer-dash/lib/staffSettings";
import { Icon } from "./ui";

// Light or dark for the reviewer site. It writes the site's own saved preference (the one the homepage, the Docs and the platform read),
// and ThemeBridge maps it onto Pixl's data-theme. A reviewer who fixed light or dark in Settings has that setting changed too, or the
// switch would be undone on the next page load. Pixl has no switch in its top bar, so this is a plain ghost button in its classes.
export default function ThemeToggle({ settings }: { settings: StaffSettings }) {
  const { theme: site, setTheme } = useDisplayPreferences();
  const [picked, setPicked] = useState(settings.theme);
  const light = (picked === "system" ? site : picked) === "light";
  const flip = () => {
    const next = light ? "dark" : "light";
    setTheme(next);
    // The site may already hold this value, in which case nothing tells ThemeBridge to repaint.
    document.documentElement.dataset.theme = next;
    if (picked === "system") return;
    setPicked(next);
    void saveStaffSettings({ ...settings, theme: next }).catch(() => {});
  };
  return (
    <button type="button" className="hc-btn hc-btn-ghost hc-btn-sm reviewer-theme-switch" aria-pressed={light} onClick={(event) => fadeTheme(event, flip)} title="Switch between light and dark">
      <Icon glyph={light ? "moon" : "sun"} size={20} className="rv-topbar-icon" />
      <span className="rv-topbar-word">{light ? "Dark" : "Light"}</span>
    </button>
  );
}
