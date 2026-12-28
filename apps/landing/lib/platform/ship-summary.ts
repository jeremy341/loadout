// What the ship page says about a ship beside its checks: the new hours, the Ore they are worth, and where each failing check is
// fixed. Pure: no database. The rules themselves stay in ship-gate.ts; nothing here decides whether a ship may go.
//
// API:
//   shipNewMinutes(journals)      minutes no review has approved yet, counted as the gate's update minimum counts them
//   shipEstimate(prior, minutes)  -> { minutes, ore }   the Ore if a reviewer approves all of those minutes
//   blockingItems(items)          the failing checks the page cannot clear itself (all but the confirmation and the change note)
//   shipFix(code, base, repoUrl)  -> { label, href } | null   the link to the place that check is fixed
import { checkLinkUrl } from "./profile";
import { updateShipCredit } from "./review-rules";
import { BUILDER_CODES, type ShipCode, type ShipItem, type ShipJournal } from "./ship-gate";

export function shipNewMinutes(journals: readonly ShipJournal[]): number {
  return Math.round(journals.filter((entry) => !entry.approved).reduce((sum, entry) => sum + (Number.isFinite(entry.hours) ? Math.max(0, entry.hours) * 60 : 0), 0));
}

export type ShipEstimate = { minutes: number; ore: number };

export function shipEstimate(priorApprovedMinutes: number, newMinutes: number): ShipEstimate {
  const credit = updateShipCredit({ priorApprovedMinutes, totalMinutes: priorApprovedMinutes + newMinutes });
  return { minutes: credit.newMinutes, ore: credit.ore };
}

export const blockingItems = (items: readonly ShipItem[]): ShipItem[] => items.filter((item) => item.state === "fail" && !BUILDER_CODES.includes(item.code));

export type ShipFix = { label: string; href: string };

const SETTINGS = { label: "Fix in project settings", at: "?tab=settings" };
const JOURNAL = { label: "Fix in the journal", at: "" };
const ON_PROJECT: Partial<Record<ShipCode, { label: string; at: string }>> = {
  description_required: SETTINGS,
  track_required: SETTINGS,
  source_required: SETTINGS,
  source_invalid: SETTINGS,
  demo_required: SETTINGS,
  demo_invalid: SETTINGS,
  demo_is_repo: SETTINGS,
  design_demo_invalid: SETTINGS,
  build_demo_video_required: SETTINGS,
  repo_not_git: SETTINGS,
  repo_not_found: SETTINGS,
  demo_unreachable: SETTINGS,
  hackatime_hours: SETTINGS,
  cover_required: { label: "Add an image", at: "?tab=settings#project-image" },
  journal_too_short: JOURNAL,
  journal_images: JOURNAL,
  build_media_missing: JOURNAL,
  update_minimum: { label: "Log hours", at: "/journal/new" },
  lapse_required: { label: "Add a recording", at: "/journal/new" },
};
// These read the source repository, so that is where they are fixed.
const IN_REPOSITORY: readonly ShipCode[] = ["readme_missing", "readme_too_short", "readme_no_image", "bom_missing", "step_missing", "cad_source_missing"];

// `base` is the project's own page. A check nobody can fix from a link (eligibility) has none; its message says what to do.
export function shipFix(code: ShipCode, base: string, repoUrl: string | null): ShipFix | null {
  if (code === "address_required") return { label: "Open Hack Club Auth", href: "https://auth.hackclub.com" };
  if (IN_REPOSITORY.includes(code)) {
    const repo = checkLinkUrl(repoUrl ?? "", "source link");
    return repo.ok && repo.url ? { label: "Fix in the repository", href: repo.url } : { label: SETTINGS.label, href: `${base}${SETTINGS.at}` };
  }
  const place = ON_PROJECT[code];
  return place ? { label: place.label, href: `${base}${place.at}` } : null;
}
