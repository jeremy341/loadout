"use client";

import { useEffect } from "react";

// The staff area's theme hangs off attributes on <html> (data-theme, data-font, ...) that its root layout sets. LOADOUT's root layout
// owns <html>, so this sets them from the reviewer layout instead. The light or dark choice follows the site's own setting
// (data-display-theme, written by the display preferences and read by the homepage, the Docs and the platform); a light or dark
// chosen in the settings wins when a page loads, as in Pixl (its editor themes are not offered here).
export default function ThemeBridge({ theme, font, monoFont, density }: { theme: string; font: string; monoFont: string; density: string }) {
  useEffect(() => {
    const root = document.documentElement;
    const apply = (fixed?: string) => {
      const site = root.dataset.displayTheme === "light" ? "light" : "dark";
      root.dataset.theme = fixed === "dark" || fixed === "light" ? fixed : site;
      root.dataset.font = font;
      root.dataset.monoFont = monoFont;
      root.dataset.density = density;
    };
    apply(theme);
    // A later change of the site's theme is the reviewer using a theme switch, so it wins over what the page loaded with.
    const watch = new MutationObserver(() => apply());
    watch.observe(root, { attributes: true, attributeFilter: ["data-display-theme"] });
    return () => {
      watch.disconnect();
      for (const key of ["theme", "font", "monoFont", "density"]) delete root.dataset[key];
    };
  }, [theme, font, monoFont, density]);
  return null;
}
