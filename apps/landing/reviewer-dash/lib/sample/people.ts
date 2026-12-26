// The data functions the People pages (players, projects, reviewers, team, fulfillers) import from reviewer-dash/lib/db.ts. Same names
// and return shapes as Pixl's lib/db.ts; the rows are sample data (./people-data.ts) with the in-memory store laid over them.
// db.ts re-exports this file, so a page keeps importing from "@/reviewer-dash/lib/db".
import type {
  AdminRow,
  BanRow,
  ModActionRow,
  PlayerStateRow,
  ProjectRow,
  ProjectWithUser,
  ReviewerStats,
  ViolationRow,
} from "../db";
import { AUDITS, PROJECTS, USERS } from "./index";
import { store } from "./store";
import { listActiveBans, listViolations, moderationForPlayer, reportsAgainstOwner } from "./moderation";
import { builderProjects, countBuilderProjects, listLiveAccounts, liveAccount, type BuilderProject } from "./people-live";
import { loadCountedAudits, loadReal, sampleShipsOn } from "../real";
import { isReviewVerdict } from "../reviewStats";
import {
  OWNER_IDS,
  peopleStore,
  playerById,
  playerRows,
  teamKeysForPeople,
  addUnshippedProjects,
  type HelperRowSample,
  type TeamLogRow,
  type PayoutSettings,
} from "./people-data";

addUnshippedProjects();

type HelperRow = HelperRowSample;
type FulfillerRow = HelperRowSample;
export type ReviewPayoutSettings = PayoutSettings;
export type { TeamLogRow };

// ---- Players ----

export function banIsActive(b: BanRow): boolean {
  if (b.lifted_at) return false;
  if (!b.expires_at) return true;
  return new Date(b.expires_at).getTime() > Date.now();
}

const projectOf = (row: ProjectRow): ProjectRow => ({ ...row, ...(store.overrides.get(row.id) ?? {}) });

// The sample builders first match the search, then the accounts the database holds (when one is configured). A sample builder is
// u-<handle>; an account is its Person id, which is what the moderation, order and report rows link by. `live` tells them apart.
export async function listPlayers(query?: string) {
  const needle = (query ?? "").replace(/[,()%*\\]/g, " ").trim().toLowerCase();
  const sample = (sampleShipsOn() ? playerRows() : [])
    .filter((u) => !needle || u.display_name.toLowerCase().includes(needle) || u.real_name.toLowerCase().includes(needle))
    .map((u) => ({ ...u, live: false }));
  const accounts = (await listLiveAccounts(needle)).map((u) => ({ ...u, live: true }));
  const taken = new Set(sample.map((u) => u.id));
  const users = [...sample, ...accounts.filter((u) => !taken.has(u.id))].sort((a, b) => b.created_at.localeCompare(a.created_at));
  // The ban and violation rows come from the database when its tables have rows (see ./moderation); a sample builder matches none of them.
  const bans = await listActiveBans(users.map((u) => u.id));
  const violations = await listViolations(5000);
  const projectCounts = await countBuilderProjects(accounts.map((u) => u.id));
  return users.map((u) => ({
    ...u,
    projectCount: u.live ? (projectCounts.get(u.id) ?? 0) : PROJECTS.filter((p) => p.user_id === u.id).length,
    violationCount: violations.filter((v) => v.user_id === u.id).length,
    activeBan: (bans.find((b) => b.user_id === u.id && banIsActive(b as BanRow)) as BanRow | undefined) ?? null,
  }));
}

// A sample builder (u-<handle>) first, then the account whose Person id or handle the address names. A real person's projects are the
// ones they own or joined, drafts included; the bans, violations and proposals are the database rows for that id either way.
export async function getPlayer(id: string) {
  const sample = sampleShipsOn() ? playerById(id) : null;
  const user = sample ?? (await liveAccount(id));
  if (!user) return null;
  const live = !sample;
  const projects: BuilderProject[] = live
    ? await builderProjects(user.id)
    : PROJECTS.filter((p) => p.user_id === user.id)
        .map(projectOf)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((p) => ({ ...p, on_desk: true, teammate: false }));
  // The bans, the ban log, violations and open proposals for this builder: database rows when the tables have rows, else the sample.
  const { bans, actions: logRows, violations, proposals } = await moderationForPlayer(user.id);
  const states: PlayerStateRow[] = [];
  // The same log the Bans page shows, so a ban, a lift or a warning made anywhere appears here at once.
  const actions: ModActionRow[] = [
    ...violations.map((v, i): ModActionRow => ({ id: 800 + i, user_id: user.id, action: "note", detail: `${v.kind}: ${v.content}`, actor: v.issued_by || "Unknown", created_at: v.created_at })),
    ...logRows.map((row): ModActionRow => ({ id: row.id, user_id: user.id, action: row.action, detail: row.detail, actor: row.actor, created_at: row.created_at })),
  ].sort((a, b) => b.created_at.localeCompare(a.created_at));
  return { user, live, states, projects, violations: violations as ViolationRow[], bans: bans as BanRow[], actions, proposals };
}

export async function pageReportsAgainst(targetId: string, page?: string) {
  return reportsAgainstOwner(targetId, page);
}

export async function displayNamesBySlackId(ids: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (ids.length === 0) return map;
  for (const u of USERS()) {
    if (u.slack_id && ids.includes(u.slack_id)) map.set(u.slack_id, u.real_name || u.display_name);
  }
  return map;
}

// ---- Projects ----

const projectNumber = (query?: string): number | null => {
  const m = /^#?(\d{1,9})$/.exec((query ?? "").trim());
  return m ? Number(m[1]) : null;
};

// The real ships the desk holds, and the sample projects only in sample mode. `limit` is for the page; the export takes all.
export async function listProjects(
  query?: string,
  opts: { archived?: boolean; includeArchived?: boolean; limit?: number } = {},
): Promise<ProjectWithUser[]> {
  const needle = (query ?? "").trim().toLowerCase();
  const number = projectNumber(query);
  const real = await loadReal();
  const sample = sampleShipsOn();
  const rows = [...(sample ? PROJECTS.map(projectOf) : []), ...real.projects].filter((p) => {
    if (opts.archived) {
      if (!p.archived_at) return false;
    } else if (!opts.includeArchived && p.archived_at) return false;
    if (!needle) return true;
    return p.name.toLowerCase().includes(needle) || (number !== null && p.id === number);
  });
  const users = new Map(sample ? USERS().map((row) => [row.id, row]) : []);
  return rows
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, opts.limit ?? 500)
    .map((p) => {
      const u = real.users.get(p.user_id) ?? users.get(p.user_id);
      return { ...p, users: u ? { id: u.id, display_name: u.display_name, real_name: u.real_name, slack_id: u.slack_id, birthday: u.birthday } : null };
    });
}

// ---- The team ----

export async function getAdmin(slackId: string): Promise<AdminRow | null> {
  return peopleStore.admins.get(slackId) ?? null;
}

export async function listAdmins(): Promise<AdminRow[]> {
  return [...peopleStore.admins.values()].sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export async function listHelpers(): Promise<HelperRow[]> {
  return [...peopleStore.helpers.values()].sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export async function listFulfillers(): Promise<FulfillerRow[]> {
  return [...peopleStore.fulfillers.values()].sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export async function getTeamChange(id: number): Promise<TeamLogRow | null> {
  return peopleStore.log.find((row) => row.id === id) ?? null;
}

export async function listTeamLog(limit = 20): Promise<TeamLogRow[]> {
  return [...peopleStore.log].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit);
}

export async function getReviewPayoutSettings(): Promise<ReviewPayoutSettings> {
  return peopleStore.payout;
}

export const teamOwnerIds = (): string[] => [...OWNER_IDS];

// ---- Stats ----

// Who a review audit belongs to: the "Name (id)" label the audits carry holds the id in brackets.
const reviewerIdOf = (label: string): string => /\(([^)]+)\)\s*$/.exec(label)?.[1] ?? label;

export async function reviewerStatsBySlackId(): Promise<Map<string, ReviewerStats>> {
  const map = new Map<string, ReviewerStats & { _seconds: number; _timed: number; _repo: number }>();
  const real = await loadCountedAudits();
  // A real reviewer is keyed by the person, as the team pages key their rows.
  const keys = await teamKeysForPeople(real.flatMap((a) => (a.actor_id ? [a.actor_id] : [])));
  for (const a of [...real, ...(sampleShipsOn() ? [...store.audits, ...AUDITS] : [])]) {
    if (!isReviewVerdict(a.verdict)) continue;
    const id = (a.actor_id && keys.get(a.actor_id)) || reviewerIdOf(a.reviewer);
    const s = map.get(id) ?? { reviews: 0, approved: 0, firstPass: 0, needsChanges: 0, hoursApproved: 0, avgSeconds: 0, repoOpenRate: 0, flagged: 0, lastReview: null, _seconds: 0, _timed: 0, _repo: 0 };
    s.reviews += 1;
    if (a.verdict === "approved") {
      s.approved += 1;
      s.hoursApproved += Number(a.approved_hours) || 0;
    }
    if (a.verdict === "first_pass_approved") s.firstPass += 1;
    if (a.verdict === "needs_changes") s.needsChanges += 1;
    if (a.total_seconds > 0) {
      s._seconds += a.total_seconds;
      s._timed += 1;
    }
    if (a.repo_opened) s._repo += 1;
    if (auditFlagsOf(a).length > 0) s.flagged += 1;
    if (!s.lastReview || a.created_at > s.lastReview) s.lastReview = a.created_at;
    map.set(id, s);
  }
  const out = new Map<string, ReviewerStats>();
  for (const [id, s] of map) {
    out.set(id, {
      reviews: s.reviews,
      approved: s.approved,
      firstPass: s.firstPass,
      needsChanges: s.needsChanges,
      hoursApproved: s.hoursApproved,
      avgSeconds: s._timed ? Math.round(s._seconds / s._timed) : 0,
      repoOpenRate: s.reviews ? s._repo / s.reviews : 0,
      flagged: s.flagged,
      lastReview: s.lastReview,
    });
  }
  return out;
}

function auditFlagsOf(a: { verdict: string; total_seconds: number; repo_opened: boolean }): string[] {
  const flags: string[] = [];
  if (a.total_seconds > 0 && a.total_seconds < 60) flags.push("under a minute");
  if ((a.verdict === "approved" || a.verdict === "first_pass_approved") && !a.repo_opened) flags.push("repo never opened");
  return flags;
}
