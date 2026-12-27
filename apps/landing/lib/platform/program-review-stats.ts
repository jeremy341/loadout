// The Reviews and Hours tabs of Program stats. Aggregate only: reviewers are named, builders never, and a figure drawn from the
// hours of fewer than MIN_GROUP builders is left out or merged. Server only; the page is owner-gated.
//
// What is read, and from where:
//   verdicts      review.verdict and review.ban audit rows. An outcome is a final one: approved, needs changes or banned.
//   waits         projects whose latest ship is in the window: submittedAt to its first verdict, and to its first final one.
//                 Earlier cycles of a reshipped project have no submit time on record.
//   backlog       projects waiting now, by age, on the real clock (`clock`). Not tied to the window.
//   approved      the newMinutes of final approvals, never more than the project still holds, so an unshipped one drops out.
//   cut           claimed less approved on a project's latest approval; the kinds of cut are read from its journal entries.
//   source        approved journal entries of those projects: Hackatime lines (tracked) against written ones.
//   AI            minutes a reviewer put down as AI-assisted on an approval, against the claim; and the builder's own percentage.
import { db } from "./db";
import { change, windowStart, type StatWindow } from "./program-stats";
import { TRACKS } from "./progress";
import { LIVE_PROJECT } from "./project-shelf";
import { PARKED_STATUS } from "./review";

export const MIN_GROUP = 3;
export const OTHER_TRACKS = "Other tracks";
export const OUTCOMES = ["approved", "needsChanges", "banned"] as const;
export type Outcome = (typeof OUTCOMES)[number];
const REASONS: Record<string, string> = { hours: "Hours", readme: "README", ai: "AI", track: "Track", other: "Other" };
const TOP_REVIEWERS = 5;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

export type Count = { label: string; count: number };
export type Bucket = { from: string; to: string };

const dayKey = (date: Date) => date.toISOString().slice(0, 10);
const round = (value: number) => Math.round(value * 10) / 10;
const hoursOf = (minutes: number) => round(minutes / 60);
const sum = (values: readonly number[]) => values.reduce((total, n) => total + n, 0);
const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null);
const distinct = (values: readonly string[]) => new Set(values).size;

/** Days for a window of a month or less, weeks ending today for a longer one. `of` is the bucket a date falls in, or -1. */
export function buckets(now: Date, days: number, size = days > 31 ? 7 : 1) {
  const count = Math.ceil(days / size);
  const first = windowStart(now, days).getTime();
  const end = first + days * DAY_MS;
  // The oldest week is short when the window is not a whole number of weeks.
  const edge = (i: number) => Math.max(first, end - (count - i) * size * DAY_MS);
  const list: Bucket[] = Array.from({ length: count }, (_, i) => ({ from: dayKey(new Date(edge(i))), to: dayKey(new Date(edge(i + 1) - DAY_MS)) }));
  const of = (date: Date) => {
    const t = date.getTime();
    return t < first || t >= end ? -1 : count - 1 - Math.floor((end - 1 - t) / (size * DAY_MS));
  };
  return { size, list, of };
}

/** Counts into ranges. `edges` are the upper bounds, so there is one more label than edges. */
export function histogram(values: readonly number[], edges: readonly number[], labels: readonly string[]): Count[] {
  const out = labels.map((label) => ({ label, count: 0 }));
  for (const value of values) {
    const at = edges.findIndex((edge) => value < edge);
    out[at === -1 ? labels.length - 1 : at]!.count += 1;
  }
  return out;
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return round((sorted[Math.floor((sorted.length - 1) / 2)]! + sorted[Math.ceil((sorted.length - 1) / 2)]!) / 2);
}

const WAIT_EDGES = [24, 72, 168, 336];
const WAIT_LABELS = ["<1d", "1-3d", "3-7d", "7-14d", "14d+"];

export type VerdictRow = { projectId: string; actorId: string; action: string; verdict: string | null; reasonCode: string | null; at: Date };

export function outcomeOf(row: Pick<VerdictRow, "action" | "verdict">): Outcome | null {
  if (row.action === "review.ban") return "banned";
  return row.verdict === "approved" ? "approved" : row.verdict === "needs_changes" ? "needsChanges" : null;
}

/** Hours from each ship to its first verdict and to its first final one. Unanswered ships are left out of that list. */
export function waits(ships: readonly { id: string; submittedAt: Date }[], verdicts: readonly VerdictRow[]) {
  const byProject = new Map<string, VerdictRow[]>();
  for (const row of [...verdicts].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    const rows = byProject.get(row.projectId);
    if (rows) rows.push(row);
    else byProject.set(row.projectId, [row]);
  }
  const first: number[] = [];
  const final: number[] = [];
  for (const ship of ships) {
    const after = (byProject.get(ship.id) ?? []).filter((row) => row.at >= ship.submittedAt);
    const decided = after.find((row) => outcomeOf(row) !== null);
    if (after[0]) first.push((after[0].at.getTime() - ship.submittedAt.getTime()) / HOUR_MS);
    if (decided) final.push((decided.at.getTime() - ship.submittedAt.getTime()) / HOUR_MS);
  }
  return { first, final };
}

function outcomeTotals(rows: readonly VerdictRow[]) {
  const totals = { approved: 0, needsChanges: 0, banned: 0 };
  for (const row of rows) {
    const outcome = outcomeOf(row);
    if (outcome) totals[outcome] += 1;
  }
  const decided = totals.approved + totals.needsChanges + totals.banned;
  return { ...totals, decided, rate: percent(totals.approved, decided) };
}

export async function loadReviewStats(days: StatWindow, now: Date = new Date(), clock: Date = now) {
  const since = windowStart(now, days);
  const before = windowStart(since, days + 1);
  const end = new Date(windowStart(now, 1).getTime() + DAY_MS);
  const time = buckets(now, days);

  const [audits, ships, waiting] = await Promise.all([
    db().auditEvent.findMany({
      // No upper bound: a ship late in a past window may have been answered after it. Outcomes are cut to the window below.
      where: { targetType: "project", action: { in: ["review.verdict", "review.ban"] }, createdAt: { gte: before } },
      select: { targetId: true, actorId: true, action: true, after: true, createdAt: true },
    }),
    db().project.findMany({ where: { submittedAt: { gte: before, lt: end } }, select: { id: true, submittedAt: true, resubmitCount: true } }),
    db().project.findMany({
      where: { status: { in: ["submitted", "in-review", PARKED_STATUS, "second-pass"] }, submittedAt: { not: null }, ...LIVE_PROJECT },
      select: { status: true, submittedAt: true },
    }),
  ]);
  const rows: VerdictRow[] = audits.map((row) => {
    const after = (row.after ?? {}) as { verdict?: unknown; reasonCode?: unknown };
    return {
      projectId: row.targetId,
      actorId: row.actorId,
      action: row.action,
      verdict: typeof after.verdict === "string" ? after.verdict : null,
      reasonCode: typeof after.reasonCode === "string" ? after.reasonCode : null,
      at: row.createdAt,
    };
  });
  const current = rows.filter((row) => row.at >= since && row.at < end);
  const earlier = rows.filter((row) => row.at < since);
  const totals = outcomeTotals(current);
  const then = outcomeTotals(earlier);

  const byBucket = time.list.map(() => [] as VerdictRow[]);
  for (const row of current) byBucket[time.of(row.at)]?.push(row);

  // A day has too few verdicts for a steady rate, so beyond a week the trend is read week by week.
  const weeks = buckets(now, days, days > 7 ? 7 : 1);
  const byWeek = weeks.list.map(() => [] as VerdictRow[]);
  for (const row of current) byWeek[weeks.of(row.at)]?.push(row);

  const perActor = new Map<string, number>();
  for (const row of current) perActor.set(row.actorId, (perActor.get(row.actorId) ?? 0) + 1);
  const ranked = [...perActor].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const top = ranked.slice(0, TOP_REVIEWERS).map(([id]) => id);
  const named = top.length ? await db().person.findMany({ where: { id: { in: top } }, select: { id: true, displayName: true } }) : [];
  const names = new Map(named.map((p) => [p.id, p.displayName]));
  const activity = (keep: (row: VerdictRow) => boolean) => byBucket.map((list) => list.filter(keep).length);
  const reviewers = top.map((id) => ({ id, name: names.get(id) ?? "Former staff", total: perActor.get(id)!, counts: activity((row) => row.actorId === id) }));
  if (ranked.length > top.length) {
    const rest = activity((row) => !top.includes(row.actorId));
    reviewers.push({ id: "others", name: "Others", total: sum(rest), counts: rest });
  }

  const dated = ships.map((ship) => ({ id: ship.id, submittedAt: ship.submittedAt!, resubmits: ship.resubmitCount }));
  const shipsNow = dated.filter((ship) => ship.submittedAt >= since);
  const waitNow = waits(shipsNow, rows);
  const waitThen = waits(
    dated.filter((ship) => ship.submittedAt < since),
    rows,
  );
  const age = (rowsNow: typeof waiting) => histogram(rowsNow.map((row) => (clock.getTime() - row.submittedAt!.getTime()) / HOUR_MS), WAIT_EDGES, WAIT_LABELS);
  const firstAge = age(waiting.filter((row) => row.status === "submitted" || row.status === "in-review"));
  const laterAge = age(waiting.filter((row) => row.status === PARKED_STATUS || row.status === "second-pass"));

  const firstHistogram = histogram(waitNow.first, WAIT_EDGES, WAIT_LABELS);
  const finalHistogram = histogram(waitNow.final, WAIT_EDGES, WAIT_LABELS);
  const resubmits = histogram(
    shipsNow.map((ship) => ship.resubmits),
    [1, 2, 3],
    ["0", "1", "2", "3+"],
  );

  return {
    buckets: time.list,
    bucketDays: time.size,
    totals,
    // Against the window before; a window with no verdicts gives no comparison.
    changes: {
      decided: change(totals.decided, earlier.length ? then.decided : null),
      rate: change(totals.rate, then.rate),
      firstHours: change(median(waitNow.first), median(waitThen.first)),
      finalHours: change(median(waitNow.final), median(waitThen.final)),
    },
    outcomes: byBucket.map((list) => outcomeTotals(list)),
    rates: weeks.list.map((span, i) => ({ ...span, ...outcomeTotals(byWeek[i]!) })),
    waits: {
      firstHours: median(waitNow.first),
      finalHours: median(waitNow.final),
      rows: WAIT_LABELS.map((label, i) => ({ label, first: firstHistogram[i]!.count, final: finalHistogram[i]!.count })),
    },
    backlog: {
      total: waiting.length,
      rows: WAIT_LABELS.map((label, i) => ({ label, first: firstAge[i]!.count, second: laterAge[i]!.count })),
    },
    resubmits,
    ships: shipsNow.length,
    reasons: Object.entries(REASONS)
      .map(([code, label]) => ({ label, count: current.filter((row) => outcomeOf(row) === "needsChanges" && (row.reasonCode ?? "other") === code).length }))
      .filter((row) => row.count > 0),
    reviewers,
  };
}

export type ReviewStats = Awaited<ReturnType<typeof loadReviewStats>>;

export type Approval = {
  projectId: string;
  ownerId: string;
  track: string;
  at: Date;
  minutes: number;
  claimed: number;
  total: number;
  ai: number | null;
};

/** Gives each project's approvals no more than it still holds, newest first. */
export function capToHeld<T extends Pick<Approval, "projectId" | "at" | "minutes">>(approvals: readonly T[], held: ReadonlyMap<string, number>): T[] {
  const left = new Map(held);
  return [...approvals]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .flatMap((row) => {
      const minutes = Math.min(row.minutes, left.get(row.projectId) ?? 0);
      if (minutes <= 0) return [];
      left.set(row.projectId, left.get(row.projectId)! - minutes);
      return [{ ...row, minutes }];
    });
}

/**
 * The series a by-track chart may show. Tracks with fewer than MIN_GROUP builders are merged; a merge still too small takes in the
 * smallest other track, so it cannot be worked out by taking the rest from the total. Fewer than MIN_GROUP builders in all: none.
 */
export function trackGroups(rows: readonly { track: string; ownerId: string }[]): { name: string; tracks: string[] }[] {
  if (distinct(rows.map((row) => row.ownerId)) < MIN_GROUP) return [];
  const builders = (tracks: readonly string[]) => distinct(rows.filter((row) => tracks.includes(row.track)).map((row) => row.ownerId));
  const present = [...new Set(rows.map((row) => row.track))];
  const shown = present.filter((track) => builders([track]) >= MIN_GROUP);
  const merged = present.filter((track) => !shown.includes(track));
  while (merged.length > 0 && builders(merged) < MIN_GROUP && shown.length > 0) {
    const smallest = shown.reduce((a, b) => (builders([b]) < builders([a]) ? b : a));
    shown.splice(shown.indexOf(smallest), 1);
    merged.push(smallest);
  }
  const known: readonly string[] = TRACKS;
  const groups = shown.sort((a, b) => known.indexOf(a) - known.indexOf(b)).map((track) => ({ name: track, tracks: [track] }));
  return merged.length > 0 ? [...groups, { name: OTHER_TRACKS, tracks: merged }] : groups;
}

const enough = (rows: readonly { ownerId: string }[]) => distinct(rows.map((row) => row.ownerId)) >= MIN_GROUP;

// The hours the AI rule took off: AI-assisted time counts one third, and never more than the ship actually lost.
export function aiCutMinutes(rows: readonly { claimed: number; total: number; ai: number | null }[]): number {
  return sum(rows.map((row) => Math.max(0, Math.min(row.claimed - row.total, Math.round(((row.ai ?? 0) * 2) / 3)))));
}

function hourFigures(approvals: readonly Approval[]) {
  // A project approved twice in one window (an update ship) is one claim: its latest.
  const latest = [...new Map([...approvals].sort((a, b) => a.at.getTime() - b.at.getTime()).map((row) => [row.projectId, row])).values()];
  const claimed = sum(latest.map((row) => row.claimed));
  const cut = sum(latest.map((row) => Math.max(0, row.claimed - row.total)));
  const assessed = latest.filter((row) => row.ai !== null && row.claimed > 0);
  return {
    latest,
    hours: hoursOf(sum(approvals.map((row) => row.minutes))),
    ships: approvals.length,
    medianHours: enough(approvals) ? median(approvals.map((row) => row.minutes / 60)) : null,
    cutPercent: enough(latest) ? percent(cut, claimed) : null,
    claimedHours: enough(latest) ? hoursOf(claimed) : null,
    cutHours: enough(latest) ? hoursOf(cut) : null,
    aiPercent: enough(assessed) ? percent(sum(assessed.map((row) => Math.min(row.ai!, row.claimed))), sum(assessed.map((row) => row.claimed))) : null,
  };
}

export async function loadHourStats(days: StatWindow, now: Date = new Date()) {
  const since = windowStart(now, days);
  const before = windowStart(since, days + 1);
  const end = new Date(windowStart(now, 1).getTime() + DAY_MS);
  const time = buckets(now, days);

  // Every approval since the window before, up to today even for a past window: the cap below needs the newest first.
  const audits = await db().auditEvent.findMany({
    where: { targetType: "project", action: "review.verdict", createdAt: { gte: before }, after: { path: ["verdict"], equals: "approved" } },
    select: { targetId: true, after: true, createdAt: true },
  });
  const projects = audits.length
    ? await db().project.findMany({
        where: { id: { in: [...new Set(audits.map((row) => row.targetId))] }, ...LIVE_PROJECT, status: { not: "banned" }, owner: { bannedAt: null } },
        select: { id: true, ownerId: true, track: true, approvedMinutes: true },
      })
    : [];
  const byId = new Map(projects.map((p) => [p.id, p]));
  const all = audits.flatMap((row): Approval[] => {
    const project = byId.get(row.targetId);
    if (!project) return [];
    const after = (row.after ?? {}) as { newMinutes?: unknown; claimedMinutes?: unknown; approvedMinutes?: unknown; aiMinutes?: unknown };
    const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
    return [
      {
        projectId: project.id,
        ownerId: project.ownerId,
        track: project.track ?? "No track",
        at: row.createdAt,
        minutes: number(after.newMinutes),
        claimed: number(after.claimedMinutes),
        total: number(after.approvedMinutes),
        ai: typeof after.aiMinutes === "number" ? after.aiMinutes : null,
      },
    ];
  });
  const approvals = capToHeld(all, new Map(projects.map((p) => [p.id, p.approvedMinutes])));
  const current = approvals.filter((row) => row.at >= since && row.at < end);
  const nowFigures = hourFigures(current);
  const thenFigures = hourFigures(approvals.filter((row) => row.at < since));
  const comparable = thenFigures.ships > 0;

  const ids = nowFigures.latest.map((row) => row.projectId);
  const [entries, declared] = await Promise.all([
    ids.length
      ? db().journalEntry.findMany({
          where: { projectId: { in: ids }, status: "approved", createdAt: { lt: end } },
          select: { hours: true, tracked: true, reviewAction: true, keptMinutes: true, totalCutMinutes: true },
        })
      : [],
    db().project.findMany({ where: { submittedAt: { gte: since, lt: end }, aiEstimatedPercent: { not: null } }, select: { ownerId: true, aiEstimatedPercent: true } }),
  ]);

  const source = { hackatime: 0, journal: 0 };
  const cuts = { trimmed: 0, rejected: 0, lowered: 0 };
  for (const entry of entries) {
    const claimed = Math.round(entry.hours * 60);
    const decided = entry.keptMinutes ?? claimed;
    source[entry.tracked ? "hackatime" : "journal"] += Math.max(0, decided - entry.totalCutMinutes);
    cuts[entry.reviewAction === "reject" ? "rejected" : "trimmed"] += Math.max(0, claimed - decided);
    cuts.lowered += entry.totalCutMinutes;
  }
  // AI time lowers a total, not an entry, so its bar comes out of the lowered totals and can never add to them.
  const aiCut = Math.min(cuts.lowered, aiCutMinutes(nowFigures.latest));
  cuts.lowered -= aiCut;

  const groups = trackGroups(current);
  const inGroup = (tracks: readonly string[], rows: readonly Approval[]) => hoursOf(sum(rows.filter((row) => tracks.includes(row.track)).map((row) => row.minutes)));
  const byBucket = time.list.map(() => [] as Approval[]);
  for (const row of current) byBucket[time.of(row.at)]?.push(row);
  const shown = enough(current);

  return {
    buckets: time.list,
    bucketDays: time.size,
    // True when there are approvals, but from too few builders to draw.
    hidden: current.length > 0 && !shown,
    ships: current.length,
    hours: shown ? nowFigures.hours : null,
    medianHours: nowFigures.medianHours,
    cutPercent: nowFigures.cutPercent,
    aiPercent: nowFigures.aiPercent,
    changes: {
      hours: change(shown ? nowFigures.hours : null, comparable ? thenFigures.hours : null),
      medianHours: change(nowFigures.medianHours, thenFigures.medianHours),
      cutPercent: change(nowFigures.cutPercent, thenFigures.cutPercent),
      aiPercent: change(nowFigures.aiPercent, thenFigures.aiPercent),
    },
    overTime: shown ? byBucket.map((list) => hoursOf(sum(list.map((row) => row.minutes)))) : [],
    tracks: groups.map((group) => ({ name: group.name, hours: inGroup(group.tracks, current), counts: byBucket.map((list) => inGroup(group.tracks, list)) })),
    perShip: shown
      ? histogram(
          current.map((row) => row.minutes / 60),
          [5, 10, 20, 40],
          ["<5h", "5-10h", "10-20h", "20-40h", "40h+"],
        )
      : [],
    claim: enough(nowFigures.latest) ? { claimed: nowFigures.claimedHours!, cut: nowFigures.cutHours! } : null,
    cutKinds: enough(nowFigures.latest)
      ? [
          { label: "AI time", count: hoursOf(aiCut) },
          { label: "Entries trimmed", count: hoursOf(cuts.trimmed) },
          { label: "Entries rejected", count: hoursOf(cuts.rejected) },
          { label: "Total lowered", count: hoursOf(cuts.lowered) },
        ].filter((row) => row.count > 0)
      : [],
    source: enough(nowFigures.latest) && source.hackatime + source.journal > 0 ? { hackatime: hoursOf(source.hackatime), journal: hoursOf(source.journal) } : null,
    declaredAi: enough(declared)
      ? histogram(
          declared.map((p) => p.aiEstimatedPercent!),
          [1, 26, 51, 76],
          ["0%", "1-25%", "26-50%", "51-75%", "76-100%"],
        )
      : [],
  };
}

export type HourStats = Awaited<ReturnType<typeof loadHourStats>>;
