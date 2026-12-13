"use client";

import { useEffect } from "react";
import { siteConfig } from "../../site-config";

// A plain hello for anyone who opens the developer console on the homepage or the public Docs (.ulpi/design/mine-marker-pass.md).
// Once per page load: the flag survives client navigation between pages that both mount it.
let greeted = false;

export const CONSOLE_GREETING = [
  "Glück auf! You found the shaft.",
  `LOADOUT is built in the open: read the Docs at /docs and the code at ${siteConfig.githubUrl}.`,
  "psst: ↑ ↑ ↓ ↓ ← → ← → B A on the homepage.",
] as const;

export function ConsoleGreeting() {
  useEffect(() => {
    if (greeted) return;
    greeted = true;
    const [title, ...lines] = CONSOLE_GREETING;
    console.info(`%c${title}%c\n${lines.join("\n")}`, "font-weight: 700; font-size: 14px", "font-weight: 400");
  }, []);
  return null;
}
