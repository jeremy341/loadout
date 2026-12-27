// What the home page (/dashboard) shows: the one next step, the Ore balances, the first saved shop item and the four track levels.
// Server only (uses the database). Read only. The pure rules (which project, what it needs, how far the Ore gets) are tested in
// home-data.test.ts. The next step follows the project page's: the same ship checks, the same button for each kind of blocker.
import { NOT_ARCHIVED } from "./project-shelf";
import { db } from "./db";
import { eligibilityRefusal } from "./eligibility-gate";
import { journalOpen } from "./journal";
import { journalStats, listJournal } from "./journal-data";
import { ledgerBalances } from "./ledger-data";
import { shipJournals } from "./media-data";
import { pendingTracked, trackedShipJournals } from "./tracked-time";
import { getOwnProfile } from "./profile-data";
import { trackProgressForPerson } from "./progress-data";
import { approvedHoursByTrack } from "./progress";
import { phaseOf, STATUS, parseStatus } from "./project-status";
import { projectTabHref } from "./project-tabs";
import { lockFor, priceFor, type TrackHours } from "./shop";
import { shopItemFromDb } from "./shop-data";
import { checkShip, firstTriggerBlocker, type ShipBlocker } from "./ship-gate";
import { shipSources } from "./ship-sources";
import { activeSalePercent } from "./shop-sale-data";
import { uploadsEnabled } from "./uploads";
import { listSaved } from "./wishlist-data";

// Ship blockers a builder clears by editing the project's details, so the step opens Settings and not the journal.
const FIXED_IN_SETTINGS: readonly string[] = ["description_required", "track_required", "source_required", "source_invalid", "demo_required", "demo_invalid", "demo_is_repo", "design_demo_invalid", "build_demo_video_required", "repo_not_git", "repo_not_found", "demo_unreachable"];
// Blockers a journal entry cannot clear: the project page holds the image control and the rest are fixed outside LOADOUT.
const NOT_FIXED_BY_JOURNAL: readonly string[] = ["cover_required", "hackatime_hours", "address_required"];

export type NextStep = { text: string; label: string; href: string };

// The newest project the builder can still change. With none, the newest one that is waiting for a reviewer. Approved and banned
// projects are finished. The list must be newest first.
export function newestUnfinished<T extends { status: string }>(projects: readonly T[]): T | null {
  return projects.find((project) => phaseOf(project.status) === "open") ?? projects.find((project) => phaseOf(project.status) === "waiting") ?? null;
}

export function nextStepFor(project: { id: string; status: string; rejectedAt?: Date | null }, blocker: ShipBlocker | null): NextStep {
  const base = `/dashboard/projects/${project.id}`;
  const status = parseStatus(project.status);
  // A rejected project keeps the status it had, so that status' line would say it is still in review.
  if (project.rejectedAt && !journalOpen(project.status)) {
    return { text: "This project was rejected. You can ship it again.", label: "See where it stands", href: `${base}#ship` };
  }
  if (project.rejectedAt) return { text: "This project was rejected. Fix it, then ship it again.", label: "Review and ship", href: `${base}/ship` };
  if (!journalOpen(project.status)) {
    return { text: status ? STATUS[status].line : "Check where it stands.", label: "See where it stands", href: `${base}#ship` };
  }
  if (status === "needs-changes") return { text: "A reviewer asked for changes.", label: "See what to change", href: `${base}/ship` };
  if (!blocker) return { text: "Ready to ship.", label: "Review and ship", href: `${base}/ship` };
  if (FIXED_IN_SETTINGS.includes(blocker.code)) return { text: blocker.message, label: "Edit project details", href: projectTabHref(base, "settings") };
  if (NOT_FIXED_BY_JOURNAL.includes(blocker.code)) return { text: blocker.message, label: "Open the project", href: base };
  return { text: blocker.message, label: "New journal entry", href: `${base}/journal/new` };
}

// How far a balance gets towards a price: a whole percentage, rounded down, and the Ore still missing.
export function towards(ore: number, price: number): { percent: number; left: number } {
  if (price <= 0) return { percent: 100, left: 0 };
  return { percent: Math.min(100, Math.max(0, Math.floor((ore / price) * 100))), left: Math.max(0, price - ore) };
}

// `checks` is the ship checklist's progress, or null while the builder cannot act on it.
export type HomeProject = { id: string; title: string; track: string | null; step: NextStep; checks: { passed: number; total: number } | null; loggedHours: number };

// Null when there is nothing unfinished: the page then offers to start a project.
export async function homeNextStep(viewer: { id: string; email: string }): Promise<HomeProject | null> {
  const projects = await db().project.findMany({ where: { ownerId: viewer.id, ...NOT_ARCHIVED }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
  const project = newestUnfinished(projects);
  if (!project) return null;

  // The ship checks read the journal and the README, so they only run while the builder can still act on their answer.
  let blocker: ShipBlocker | null = null;
  let checks: HomeProject["checks"] = null;
  if (journalOpen(project.status) && parseStatus(project.status) !== "needs-changes") {
    const [entries, refusal, sources] = await Promise.all([listJournal(project.id), eligibilityRefusal(viewer), shipSources(project)]);
    const ship = checkShip(project, [...(await shipJournals(entries)), ...trackedShipJournals(await pendingTracked(db(), project, new Date()))], new Date(), {
      uploadsOn: uploadsEnabled(),
      eligibilityRefusal: refusal,
      priorApprovedMinutes: project.approvedMinutes,
      ...sources,
    });
    blocker = firstTriggerBlocker(ship);
    checks = { passed: ship.items.filter((item) => item.state === "pass").length, total: ship.items.length };
  }
  const { hours } = await journalStats(project.id);
  return { id: project.id, title: project.title, track: project.track, step: nextStepFor(project, blocker), checks, loggedHours: Math.round(hours * 100) / 100 };
}

// The goal: the first saved item that is still in the shop, at this builder's price, and how far the confirmed Ore gets. The Home
// sheet and the Shop both show it.
export async function savedGoal(saved: readonly string[], approved: TrackHours, sale: number, confirmed: number) {
  for (const id of saved) {
    const item = await shopItemFromDb(id);
    if (!item) continue;
    const price = priceFor(item, approved, sale);
    return { item, price, lock: lockFor(item, approved), ...towards(confirmed, price.final) };
  }
  return null;
}

// The builder's other projects (all but the one the next step is about) and their two latest journal entries.
export async function homeOverview(personId: string) {
  const [projects, entries] = await Promise.all([
    db().project.findMany({ where: { ownerId: personId, ...NOT_ARCHIVED }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true, title: true, track: true, status: true } }),
    db().journalEntry.findMany({
      where: { authorId: personId, tracked: false, project: { ownerId: personId, ...NOT_ARCHIVED } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 2,
      select: { id: true, title: true, hours: true, createdAt: true, project: { select: { id: true, title: true } } },
    }),
  ]);
  const lead = newestUnfinished(projects);
  return { others: projects.filter((project) => project.id !== lead?.id), total: projects.length, entries };
}

export async function homeSummary(personId: string) {
  const [profile, balances, tracks, saved, sale] = await Promise.all([
    getOwnProfile(personId),
    ledgerBalances(personId),
    trackProgressForPerson(personId),
    listSaved(personId),
    activeSalePercent(),
  ]);
  const goal = await savedGoal(saved, approvedHoursByTrack(tracks), sale, balances.confirmed);
  return { handle: profile?.handle ?? null, ore: balances.confirmed, pending: balances.pending, tracks, goal };
}
