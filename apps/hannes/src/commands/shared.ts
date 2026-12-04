// Doc anchors the commands cite. Kept in one place so a changed heading is one edit, and so
// the same URL string is what the calculator, the advisor and the ship flow all print.

import { PROGRAM } from "../config.js";
import { truncate } from "../slack/escape.js";
import type { CalcResult } from "../loadout/calculators.js";
import type { AdvisorResult } from "../loadout/advisor.js";

export const STATUS_URL = "/docs/eligibility#where-things-stand";
export const RULES_URL = "/docs/eligibility#which-rules-can-i-rely-on";
export const HELP_URL = `${PROGRAM.docs}/faq`;

function citeLine(urls: string[]): string {
  return urls.length ? `📄 ${urls.map((u) => `<${PROGRAM.site}${u}|${u.replace("/docs/", "")}>`).join(" · ")}` : "";
}

/**
 * One renderer for calculator output, so `/hannes-ore` and `/hannes-price` cannot drift in how
 * they present a refusal or a citation, and so "not published" reads the same everywhere a
 * fact is missing (SPEC §6.1). A missing fact line is printed in full — the user needs to know
 * which number is absent, not just that something is.
 */
export function renderCalc(r: CalcResult): string {
  const head =
    r.status === "unavailable"
      ? "*Not published* — I only compute from what the docs state."
      : r.status === "invalid"
        ? "*I can't do that one.*"
        : "";
  const unavailable = r.unavailable.length
    ? `_I couldn't read ${r.unavailable.map((u) => `\`${u.key}\``).join(", ")} from ${r.unavailable.map((u) => `${PROGRAM.site}${u.url}`).join(" or ")}. So that figure isn't available here — check the page, or ask a helper._`
    : "";
  const foot = r.status === "ok" ? `_Worked from the published docs, which are marked draft: ${PROGRAM.site}${STATUS_URL}_` : "";
  return truncate([head, ...r.lines, citeLine(r.citations), unavailable, foot].filter(Boolean).join("\n\n"), 3500);
}

/** Same shape for the advisor. Its own closing disclaimer is already inside `lines`. */
export function renderAdvisor(r: AdvisorResult): string {
  const head =
    r.status === "need_more"
      ? "*I need more than that.*"
      : r.status === "unavailable"
        ? "*I can't read the docs right now.*"
        : "";
  return truncate([head, ...r.lines, citeLine(r.citations)].filter(Boolean).join("\n\n"), 3500);
}
