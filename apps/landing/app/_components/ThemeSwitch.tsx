"use client";

import type { ReactNode } from "react";
import { useDisplayPreferences } from "./display-preferences";
import { fadeTheme, fadesTheme } from "./fade-theme";

// Hidden checkbox that drives the light palette through :has(#theme:checked).
// The choice is remembered per browser so the homepage and docs stay in step.
export function ThemeSwitch() {
  const { theme, setTheme } = useDisplayPreferences();
  const light = theme === "light";

  return (
    <input
      id="theme"
      type="checkbox"
      checked={light}
      aria-label="Light mode"
      onChange={(event) => setTheme(event.currentTarget.checked ? "light" : "dark")}
      style={{ position: "absolute", opacity: 0, pointerEvents: "none" }}
    />
  );
}

// The visible label of the switch above. A crossfading press sets the theme here; any other press is left to the label, which
// toggles the checkbox. Doing both would set the theme twice and flip it straight back.
export function ThemeSwitchLabel({ className, children }: Readonly<{ className: string; children: ReactNode }>) {
  const { theme, setTheme } = useDisplayPreferences();
  return (
    <label className={className} htmlFor="theme" onClick={(event) => {
        if (fadesTheme(event)) fadeTheme(event, () => setTheme(theme === "light" ? "dark" : "light"));
      }}>
      {children}
    </label>
  );
}
