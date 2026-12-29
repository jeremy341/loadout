// The Community section: the pure rules and fixtures for the pages under /dashboard/community. The parts that are stored read
// the database through lib/platform/community-data.ts: goals (CommunityGoal rows, staff-written figures), news (News rows,
// staff-authored), events (Event rows, with a live RSVP count from EventRsvp) and the leaderboard (the same nightly snapshot
// the /api/v1 leaderboards/hours endpoint serves). The Era and Show & Tell fixtures are previews only; participant pages gate
// them to non-production or the explicit sample-preview flag and label them. The reviewer fulfilment fixture (lib/reviewer/fulfilment.ts)
// still borrows BUILDERS, the invented team. The Era rules are in plans/ROADMAP.md. The other rules here (no shop suggestions or
// voting, no permanent discounts for rank, no endless feed, no reposts) are in the internal plans.

import type { Track } from "./progress";

const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? "")).trim().toLowerCase();

export const COMMUNITY_HOME = "/dashboard/community";

// The three tabs of the Community section.
export const COMMUNITY_TABS: readonly { href: string; label: string }[] = [
  { href: COMMUNITY_HOME, label: "This Era" },
  { href: `${COMMUNITY_HOME}/events`, label: "Events" },
  { href: `${COMMUNITY_HOME}/leaderboard`, label: "Leaderboard" },
];

// Every Community page and the tab it highlights. A segment written "[id]" matches any one segment (a detail page). Query strings
// and trailing slashes are not part of an address. A path that is not in this list highlights no tab.
const COMMUNITY_PAGE_TABS: readonly { page: string; tab: string }[] = [
  { page: COMMUNITY_HOME, tab: COMMUNITY_HOME },
  { page: `${COMMUNITY_HOME}/news`, tab: COMMUNITY_HOME },
  { page: `${COMMUNITY_HOME}/news/[id]`, tab: COMMUNITY_HOME },
  { page: `${COMMUNITY_HOME}/events`, tab: `${COMMUNITY_HOME}/events` },
  { page: `${COMMUNITY_HOME}/events/[id]`, tab: `${COMMUNITY_HOME}/events` },
  { page: `${COMMUNITY_HOME}/show-and-tell/[id]`, tab: `${COMMUNITY_HOME}/events` },
  { page: `${COMMUNITY_HOME}/leaderboard`, tab: `${COMMUNITY_HOME}/leaderboard` },
];

// The tab a Community address highlights, or null when no Community page lives at that address.
export function communityTabFor(pathname: string): string | null {
  const path = (pathname.split(/[?#]/)[0] ?? "").replace(/\/+$/, "");
  const parts = path.split("/").filter(Boolean);
  for (const { page, tab } of COMMUNITY_PAGE_TABS) {
    const segments = page.split("/").filter(Boolean);
    if (segments.length !== parts.length) continue;
    if (segments.every((segment, index) => segment === "[id]" || segment === parts[index])) return tab;
  }
  return null;
}

export function isCommunityTabCurrent(pathname: string, href: string): boolean {
  return communityTabFor(pathname) === href;
}

// ---- Community Era ----
// The sequence of Eras and the four objectives are an example, not a launch order. SAMPLE_ERA is preview data only; live Era points
// come from the approved-project calculation in era-points-data.ts.
// The rules the pages state come from the owner's Era decisions:
//   - Era Points are one community total. A project adds Era Points equal to its approved hours, only at final approval, and
//     they belong to the Era that is current then; they never carry into the next Era.
//   - Each Era has one fixed threshold (the goal). Once it is hit the Era is READY TO ADVANCE, and the owner advances it
//     whenever they choose. There is no minimum number of days, and nothing advances on its own (owner, 5 December 2026).
//   - A finished Era keeps the total it had when it closed. A ban removes that builder's points from the current Era.
//   - A project marked as an Era project (a checkbox on submit) would earn +10% of its approved Ore, once, at final approval. The bonus is planned and not paid yet (plans/ROADMAP.md).
export const ERA_RULES_HREF = "/docs/eras";
export const COMMUNITY_ERAS = ["Steam", "Electrification", "Computing", "Networks", "Acceleration"] as const;
export const ERA_PREVIEW_INDEX = 1;
export const ERA_BONUS_PERCENT = 10;
export const ERA_OBJECTIVES = ["Measure", "Control", "Automate", "Optimize"] as const;

type CommunityPreviewEnvironment = Readonly<{
  NODE_ENV?: string;
  NEXT_PUBLIC_LOADOUT_SAMPLE_PREVIEW?: string;
}>;

export function communitySamplePreviewOn(env: CommunityPreviewEnvironment = process.env): boolean {
  return env.NODE_ENV !== "production" || env.NEXT_PUBLIC_LOADOUT_SAMPLE_PREVIEW === "1";
}

export type EraSummary = {
  name: string;
  points: number;
  threshold: number;
  ready: boolean;
  targetProvisional?: boolean;
};

export type EraState = EraSummary & { stageIndex: number };

export function isEraReady(input: Pick<EraState, "points" | "threshold">): boolean {
  return input.threshold > 0 && input.points >= input.threshold;
}

export function makeEraState(input: Omit<EraState, "name" | "ready">): EraState {
  const name = COMMUNITY_ERAS[input.stageIndex] ?? COMMUNITY_ERAS[0];
  return { ...input, name, ready: isEraReady(input) };
}

// Sample-only preview figures. Production pages expose them only behind the explicit preview gate.
export const SAMPLE_ERA: EraState = makeEraState({
  stageIndex: ERA_PREVIEW_INDEX,
  points: 1240,
  threshold: 2000,
});

export function eraPreviewFor(env: CommunityPreviewEnvironment = process.env): EraState | null {
  return communitySamplePreviewOn(env) ? SAMPLE_ERA : null;
}

export type EraProgressStatus = "building" | "ready";

export type EraProgress = {
  percent: number;
  pointsText: string;
  remaining: number;
  status: EraProgressStatus;
  statusLabel: string;
  statusText: string;
  current: string;
};

export const formatEraNumber = (value: number): string => (Number.isFinite(value) ? Math.max(0, value) : 0).toLocaleString("en-GB", { maximumFractionDigits: 2 });

// Everything the Overview prints about the Era, derived from one state. The percentage is whole and rounded down, so the bar
// never reads 100% before the threshold is met (goalPercent). READY TO ADVANCE only means the owner may confirm now.
export function eraProgress(state: EraSummary): EraProgress {
  const percent = goalPercent(state.points, state.threshold);
  const remaining = Math.max(0, state.threshold - state.points);
  const ready = isEraReady(state);
  const status: EraProgressStatus = ready ? "ready" : "building";
  const statusLabel = ready ? "Ready to advance" : "Building";
  const statusText = ready
    ? "The goal is hit. The owner advances the Era when they choose; it does not happen on a timer."
    : `${formatEraNumber(remaining)} more to hit the goal`;
  return {
    percent,
    pointsText: `${formatEraNumber(state.points)} of ${formatEraNumber(state.threshold)} Era Points`,
    remaining,
    status,
    statusLabel,
    statusText,
    current: state.name,
  };
}

// One approved hour is one Era Point, counted in whole points per project.
export const eraPointsFromMinutes = (minutes: number): number => Math.max(0, Math.floor(minutes / 60));

// The goal that repeats the Era meter. This Era leaves it out of Shared goals, so the same figure is not shown twice.
export const ERA_GOAL_KEY = "era-threshold";

// The Era in one short line, for the slim banner on the other Community pages.
export function eraBannerText(state?: EraState, env: CommunityPreviewEnvironment = process.env): string {
  const selected = state ?? eraPreviewFor(env);
  if (!selected) return "No live Era yet";
  const progress = eraProgress(selected);
  return `${progress.current} Era: ${progress.pointsText}, ${progress.percent}%`;
}


// ---- Builders ----
// Invented handles for the reviewer fulfilment fixtures (lib/reviewer/fulfilment.ts maps a signed-in staff member onto one
// of these people). The participant pages no longer read them: the leaderboard is real (community-data.ts).
export type HoursByTrack = Record<Track, number>;
export type CommunityBuilder = { handle: string; weekly: HoursByTrack; allTime: HoursByTrack };

const hours = (tools: number, systems: number, compute: number, hardware: number): HoursByTrack => ({ Tools: tools, Systems: systems, Compute: compute, Hardware: hardware });

export const BUILDERS: readonly CommunityBuilder[] = [
  { handle: "tinwren", weekly: hours(7, 0, 0, 3), allTime: hours(96, 12, 0, 20) },
  { handle: "quartzfox", weekly: hours(0, 5, 6, 0), allTime: hours(10, 88, 64, 0) },
  { handle: "brasskettle", weekly: hours(2, 0, 0, 9), allTime: hours(4, 0, 6, 120) },
  { handle: "mothvector", weekly: hours(0, 4, 12, 0), allTime: hours(0, 30, 141, 0) },
  { handle: "picopilgrim", weekly: hours(0, 0, 0, 9), allTime: hours(3, 0, 0, 77) },
  { handle: "solderbee", weekly: hours(5, 0, 0, 0), allTime: hours(45, 0, 0, 31) },
  { handle: "lathelark", weekly: hours(0, 8, 0, 2), allTime: hours(0, 70, 5, 18) },
  { handle: "nullwisp", weekly: hours(3, 3, 3, 0), allTime: hours(25, 25, 25, 0) },
];

// ---- Leaderboard ----
// The two windows the nightly snapshot keeps (lib/platform/stats.ts snapshot kinds leaderboard-week and leaderboard-all).
// The same totals serve /api/v1/leaderboards/hours; the math is not duplicated here, only the display rules.
export const LEADERBOARD_RANGES = ["week", "all"] as const;
export type LeaderboardRange = (typeof LEADERBOARD_RANGES)[number];
export const LEADERBOARD_RANGE_LABELS: Record<LeaderboardRange, string> = { week: "This week", all: "All time" };

// An unknown window falls back to the week, so a bad address shows the default view rather than an error.
export function parseLeaderboardRange(raw: string | string[] | undefined): LeaderboardRange {
  return first(raw) === "all" ? "all" : "week";
}

export function leaderboardHref(range: LeaderboardRange): string {
  return range === "week" ? `${COMMUNITY_HOME}/leaderboard` : `${COMMUNITY_HOME}/leaderboard?range=all`;
}

export type LeaderRow = { handle: string; hours: number; rank: number; tied: boolean };

// Most hours first, equal hours share a rank and the next rank is skipped (1, 2, 2, 4). Equal hours are listed by handle so
// the order is stable. Builders with no hours are left out.
export function rankRows(entries: readonly { handle: string; hours: number }[]): LeaderRow[] {
  const sorted = entries.filter((entry) => entry.hours > 0).sort((a, b) => b.hours - a.hours || a.handle.localeCompare(b.handle));
  const rows = sorted.map((entry, index) => {
    const rank = index > 0 && sorted[index - 1].hours === entry.hours ? 0 : index + 1;
    return { handle: entry.handle, hours: entry.hours, rank, tied: false };
  });
  rows.forEach((row, index) => {
    if (row.rank === 0) row.rank = rows[index - 1].rank;
  });
  rows.forEach((row) => {
    row.tied = rows.filter((other) => other.rank === row.rank).length > 1;
  });
  return rows;
}

// A stored snapshot keeps more rows than are served, so people who turned stats off since the nightly write can be in it.
// Filter to the people still visible first, then take the served size, then rank: a hidden person must not take a place.
export function visibleSnapshotRows(
  stored: readonly { personId: string; hours: number }[],
  visible: ReadonlyMap<string, string>,
  limit: number,
): LeaderRow[] {
  return rankRows(
    stored
      .flatMap((entry) => {
        const handle = visible.get(entry.personId);
        return handle ? [{ handle, hours: entry.hours }] : [];
      })
      .slice(0, limit),
  );
}

// Depth is 1 m per approved hour. All time it is the depth reached; in a week it is the depth gained.
export function depthLabel(range: LeaderboardRange, approvedHours: number): string {
  // Not rounded down: on the board two builders half an hour apart must not read as the same depth.
  const metres = Number.isFinite(approvedHours) ? Math.max(0, approvedHours) : 0;
  return range === "week" ? `${metres} M deeper` : `${metres} M`;
}

// ---- Show & Tell ----
// Sessions carry no dates. A past session is a sample recap; an upcoming one says its date is to be announced.
export type Showcase = { title: string; handle: string; track: Track; note: string };
export type Session = {
  id: string;
  number: number;
  status: "past" | "upcoming";
  title: string;
  summary: string;
  showcases: readonly Showcase[];
};

export const SESSIONS: readonly Session[] = [
  {
    id: "session-1",
    number: 1,
    status: "past",
    title: "Things that blink",
    summary: "A first round of short demos: lights, sensors and displays.",
    showcases: [
      { title: "Window light level logger", handle: "tinwren", track: "Hardware", note: "A light sensor and a log of how bright the room gets." },
      { title: "Tide clock on a spare e-paper screen", handle: "brasskettle", track: "Hardware", note: "Shows the next high tide as a single number." },
      { title: "Blink pattern composer", handle: "nullwisp", track: "Tools", note: "Draw a pattern, get the code for it." },
    ],
  },
  {
    id: "session-2",
    number: 2,
    status: "past",
    title: "Small servers",
    summary: "Things that run all day on very little: status pages, log shippers and small benchmarks.",
    showcases: [
      { title: "Home status page on a Pi", handle: "quartzfox", track: "Systems", note: "One page that says whether the house network is up." },
      { title: "A log shipper in 300 lines", handle: "lathelark", track: "Systems", note: "Reads a file, batches lines, sends them on." },
      { title: "Tiny inference benchmark", handle: "mothvector", track: "Compute", note: "Times the same small model on three machines." },
    ],
  },
  {
    id: "session-3",
    number: 3,
    status: "past",
    title: "Tools that rescued a bad afternoon",
    summary: "Small scripts written because something was annoying, and kept because they worked.",
    showcases: [
      { title: "Bench label printer script", handle: "solderbee", track: "Tools", note: "Turns a list of parts into a sheet of labels." },
      { title: "Pico flash helper", handle: "picopilgrim", track: "Hardware", note: "One command to flash and open the serial monitor." },
    ],
  },
  {
    id: "next-session",
    number: 4,
    status: "upcoming",
    title: "Open session",
    summary: "Builders show a project they have worked on. The format and the length are not confirmed.",
    showcases: [],
  },
  {
    id: "following-session",
    number: 5,
    status: "upcoming",
    title: "Theme to be chosen",
    summary: "The theme would be chosen with the community. Nothing is planned beyond the next session.",
    showcases: [],
  },
];

export function pastSessions(sessions?: readonly Session[], env: CommunityPreviewEnvironment = process.env): Session[] {
  const available = communitySamplePreviewOn(env) ? sessions ?? SESSIONS : [];
  return available.filter((session) => session.status === "past").sort((a, b) => b.number - a.number);
}

export function upcomingSessions(sessions?: readonly Session[], env: CommunityPreviewEnvironment = process.env): Session[] {
  const available = communitySamplePreviewOn(env) ? sessions ?? SESSIONS : [];
  return available.filter((session) => session.status === "upcoming").sort((a, b) => a.number - b.number);
}

export function findSession(id: string, env: CommunityPreviewEnvironment = process.env): Session | undefined {
  return communitySamplePreviewOn(env) ? SESSIONS.find((session) => session.id === id) : undefined;
}

export const NEXT_SESSION_LINE = "Next session: date to be announced.";

// ---- Goals (CommunityGoal rows) ----
// A goal counts the whole community's work toward one shared reward. The target is written by staff; the current figure is
// either written by staff or counted from real data (community-goals.ts).
export type CommunityGoalView = {
  id: string;
  key: string;
  title: string;
  body: string;
  current: number;
  target: number;
  // null means no end is set yet.
  endsAt: Date | null;
  closedAt: Date | null;
};

// What a goal's current figure counts. The counting itself reads the database (community-goals.ts).
export const GOAL_METRICS = ["manual", "ships", "approved_hours"] as const;
export type GoalMetric = (typeof GOAL_METRICS)[number];
export const GOAL_METRIC_LABELS: Record<GoalMetric, string> = { manual: "Manual count", ships: "Ships", approved_hours: "Approved hours" };

// Whole percent, rounded down so a goal never reads 100% before it is met. Clamped to 0..100; a target of zero or less is 0.
export function goalPercent(value: number, target: number): number {
  if (!(target > 0) || !(value > 0)) return 0;
  // A whole percentage can land just below its integer in binary floating point (29 / 100 * 100 is 28.999...), so nudge
  // the floor by a tiny epsilon. A goal that is not yet met still never reads 100%.
  if (value >= target) return 100;
  return Math.min(99, Math.floor((value * 100) / target + 1e-9));
}

// A goal states its figures in words; the bar beside them is decoration.
export function goalValueText(goal: Pick<CommunityGoalView, "current" | "target">): string {
  return `${goal.current.toLocaleString("en-GB")} of ${goal.target.toLocaleString("en-GB")}`;
}

// The fixture goals, kept only because reviewer-dash/lib/sample/content-data.ts (Pixl's sample store, owned by the reviewer
// site stream) reads its Era blurb from the first one. The participant pages read CommunityGoal rows now; this list is not
// shown to builders anywhere.
export type Goal = { id: string; title: string; text: string; unit: string; value: number; target: number; reward: string };

export const GOALS: readonly Goal[] = [
  {
    id: "era-threshold",
    title: "Meet the Era threshold",
    text: "Era Points from every finally approved project count toward the current Era. Once the goal is hit, the owner advances the Era whenever they choose.",
    unit: "Era Points",
    value: 1240,
    target: 2000,
    reward: "The next Community Era begins at an eligible weekly reset.",
  },
  {
    id: "all-four-tracks",
    title: "An approved project in every track",
    text: "Tools, Systems, Compute and Hardware each need at least one approved project in the current Era.",
    unit: "tracks",
    value: 3,
    target: 4,
    reward: "A one-use General Requisition for each builder who contributed.",
  },
  {
    id: "show-and-tell-reach",
    title: "Builders who showed a project",
    text: "Counts builders who have presented in a Show & Tell session.",
    unit: "builders",
    value: 14,
    target: 20,
    reward: "A shared collectible.",
  },
];

// ---- Events (Event rows; RSVP is a row in EventRsvp) ----
// An event's own words decide its window: RSVP is open from when it is announced until it ends. A stopped event never takes
// an RSVP (a stop is staff closing it early), and an event with no end time keeps taking them until it is stopped.
export type EventWindow = { startsAt: Date; endsAt: Date | null; stoppedAt: Date | null };

export type EventStatus = "upcoming" | "live" | "ended" | "stopped";

export const EVENT_STATUS_LABELS: Record<EventStatus, string> = {
  upcoming: "Upcoming",
  live: "Happens now",
  ended: "Ended",
  stopped: "Stopped",
};

export function eventStatus(event: EventWindow, now: Date = new Date()): EventStatus {
  if (event.stoppedAt) return "stopped";
  if (now < event.startsAt) return "upcoming";
  if (event.endsAt && now > event.endsAt) return "ended";
  return "live";
}

// RSVP is open until the end (an upcoming event takes them too), and only while the event is not stopped. The action checks
// this again before it writes, so a stale page cannot RSVP into a closed event.
export function isRsvpOpen(event: EventWindow, now: Date = new Date()): boolean {
  const status = eventStatus(event, now);
  return status === "live" || status === "upcoming";
}

export function rsvpCountText(count: number): string {
  if (count === 0) return "No builders going yet";
  return count === 1 ? "1 builder going" : `${count.toLocaleString("en-GB")} builders going`;
}
