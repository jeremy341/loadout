// The Builders and Shop tabs of Program stats. Aggregate only: no builder is identified, a small group is hidden where it could point at
// one person, and a personal shop item is never named. Server only; the page is owner-gated. The sums above the loaders are pure.
//
// The window is the last `days` UTC calendar days, today included. Charts over time use a bar or point per day, or per seven days for
// the 90 day window.
//   active     wrote a journal entry, or owns a project whose latest ship is, in the period
//   new        active for the first time ever in the period; returning: had been active before it
//   spent      confirmed Ore purchases and funding deductions, net of refunds. given: every other confirmed row, net of clawbacks
//   requisition used   one not given back: its order is not cancelled. Earned and unused are as they stand now, from approved hours
//   stuck      still placed or packed more than STUCK_DAYS after it was placed
import { creditedTrackMinutesForAll } from "./credited-progress-data";
import { db } from "./db";
import { earnedAndSpent } from "./ledger";
import { change, cohortWeeks, windowStart, type StatWindow } from "./program-stats";
import { groupLines, MIN_GROUP, OTHER } from "./program-track-stats";
import { levelForHours, TRACKS, type Track } from "./progress";
import { requisitionsEarned } from "./requisitions";
import { REQUISITION_MIN_ORE, REQUISITION_PERCENT, type TrackHours } from "./shop";

export const STUCK_DAYS = 7;
export const LOW_STOCK = 3;
const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;
const MIN_COHORTS = 8;

export type Bucket = { from: Date; to: Date };

const endOfToday = (now: Date) => new Date(windowStart(now, 1).getTime() + DAY_MS);

/** The periods of a chart over time, oldest first, ending with today. A weekly series drops the oldest days that do not make a week. */
export function buckets(now: Date, days: number): Bucket[] {
  const size = days > 30 ? 7 : 1;
  const end = endOfToday(now).getTime();
  const count = Math.floor(days / size);
  return Array.from({ length: count }, (_, i) => ({ from: new Date(end - (count - i) * size * DAY_MS), to: new Date(end - (count - i - 1) * size * DAY_MS) }));
}

/** A count that could point at one person is withheld: null for 1 or 2. */
export const safeCount = (n: number): number | null => (n > 0 && n < MIN_GROUP ? null : n);

type Act = { personId: string; at: Date };

/** Distinct active people per period, split into first-timers and those active before. */
export function activity(periods: readonly Bucket[], acts: readonly Act[], firstSeen: ReadonlyMap<string, Date>) {
  return periods.map(({ from, to }) => {
    const people = new Set(acts.filter((a) => a.at >= from && a.at < to).map((a) => a.personId));
    const fresh = [...people].filter((id) => (firstSeen.get(id) ?? from) >= from).length;
    return { from, to, active: people.size, fresh, returning: people.size - fresh };
  });
}

/**
 * Signup groups of seven days ending today, oldest first. Cell k is the share of a group active in their k-th week after joining;
 * null when that week has not begun for everyone in it. A group under MIN_GROUP is withheld, and empty groups are left out.
 */
export function retention(people: readonly { id: string; createdAt: Date }[], acts: readonly Act[], now: Date, weeks: number) {
  const end = endOfToday(now).getTime();
  const byPerson = new Map<string, number[]>();
  for (const act of acts) byPerson.set(act.personId, [...(byPerson.get(act.personId) ?? []), act.at.getTime()]);
  return Array.from({ length: weeks }, (_, i) => {
    const age = weeks - 1 - i;
    const from = end - (age + 1) * WEEK_MS;
    const to = from + WEEK_MS;
    const cohort = people.filter((p) => p.createdAt.getTime() >= from && p.createdAt.getTime() < to);
    const hidden = cohort.length > 0 && cohort.length < MIN_GROUP;
    const cells = Array.from({ length: weeks }, (_, week) => {
      if (hidden || cohort.length === 0 || week > age) return null;
      const active = cohort.filter((p) => {
        const start = p.createdAt.getTime() + week * WEEK_MS;
        return (byPerson.get(p.id) ?? []).some((at) => at >= start && at < start + WEEK_MS);
      }).length;
      return { active, share: Math.round((active / cohort.length) * 100) };
    });
    return { from: new Date(from), size: hidden ? null : cohort.length, cells };
  }).filter((row) => row.size !== 0);
}

export const LEVEL_BANDS = [
  [1, 4],
  [5, 7],
  [8, 10],
  [11, 14],
  [15, 17],
  [18, 20],
] as const;

/** Builders per level band, by their highest track level. Those under LV.1 are left out. */
export function levelBands(projects: readonly { ownerId: string; track: string | null; approvedMinutes: number }[]) {
  const minutes = new Map<string, number>();
  for (const p of projects) {
    if (!TRACKS.some((track) => track === p.track)) continue;
    const key = `${p.ownerId}\n${p.track}`;
    minutes.set(key, (minutes.get(key) ?? 0) + p.approvedMinutes);
  }
  const best = new Map<string, number>();
  for (const [key, total] of minutes) {
    const owner = key.split("\n")[0]!;
    best.set(owner, Math.max(best.get(owner) ?? 0, levelForHours(total / 60)));
  }
  const levels = [...best.values()];
  return LEVEL_BANDS.map(([low, high]) => ({ low, high, count: safeCount(levels.filter((level) => level >= low && level <= high).length) }));
}

/** Ore given, spent and still held at the end of each period. `opening` is the balance before the first one. */
export function oreSeries(periods: readonly Bucket[], rows: readonly { kind: string; amountOre: number; at: Date }[], opening: number) {
  let held = opening;
  return periods.map(({ from, to }) => {
    const { earned, spent } = earnedAndSpent(rows.filter((r) => r.at >= from && r.at < to));
    held += earned - spent;
    return { from, to, given: earned, spent, outstanding: held };
  });
}

/** Median hours of the spans, one decimal; null with fewer than MIN_GROUP builders behind them. */
export function medianSpan(spans: readonly { personId: string; hours: number }[]): number | null {
  const rows = spans.filter((s) => s.hours >= 0);
  if (new Set(rows.map((s) => s.personId)).size < MIN_GROUP) return null;
  const hours = rows.map((s) => s.hours).sort((a, b) => a - b);
  const n = hours.length;
  return Math.round(((hours[Math.floor((n - 1) / 2)]! + hours[Math.ceil((n - 1) / 2)]!) / 2) * 10) / 10;
}

export async function loadBuilderStats(days: StatWindow, now: Date = new Date()) {
  const since = windowStart(now, days);
  const before = windowStart(since, days + 1);
  const end = endOfToday(now);
  const weeks = Math.max(MIN_COHORTS, cohortWeeks(days));
  const cohortStart = new Date(end.getTime() - weeks * WEEK_MS);
  const from = before < cohortStart ? before : cohortStart;
  const recent = { gte: from, lt: end };

  const [entries, ships, firstEntries, firstShips, joined, approvedProjects, referrals] = await Promise.all([
    db().journalEntry.findMany({ where: { createdAt: recent, tracked: false }, select: { authorId: true, createdAt: true } }),
    db().project.findMany({ where: { submittedAt: recent }, select: { ownerId: true, submittedAt: true } }),
    db().journalEntry.groupBy({ by: ["authorId"], where: { tracked: false }, _min: { createdAt: true } }),
    db().project.groupBy({ by: ["ownerId"], where: { OR: [{ firstShippedAt: { not: null } }, { submittedAt: { not: null } }] }, _min: { firstShippedAt: true, submittedAt: true } }),
    db().person.findMany({
      where: { createdAt: recent },
      select: {
        id: true,
        createdAt: true,
        hackatimeLink: { select: { personId: true } },
        projects: { select: { status: true, approvedMinutes: true, firstShippedAt: true, submittedAt: true } },
        shopOrders: { where: { status: { not: "cancelled" } }, select: { id: true }, take: 1 },
      },
    }),
    db().project.findMany({ where: { approvedMinutes: { gt: 0 } }, select: { ownerId: true, track: true, approvedMinutes: true } }),
    db().referral.findMany({ select: { createdAt: true, qualifiedAt: true } }),
  ]);

  const acts: Act[] = [...entries.map((e) => ({ personId: e.authorId, at: e.createdAt })), ...ships.map((s) => ({ personId: s.ownerId, at: s.submittedAt! }))];
  const firstSeen = new Map<string, Date>();
  const seen = (id: string, at: Date | null | undefined) => {
    if (at && (!firstSeen.has(id) || at < firstSeen.get(id)!)) firstSeen.set(id, at);
  };
  for (const row of firstEntries) seen(row.authorId, row._min.createdAt);
  for (const row of firstShips) {
    seen(row.ownerId, row._min.firstShippedAt);
    seen(row.ownerId, row._min.submittedAt);
  }

  const activeBetween = (a: Date, b: Date) => new Set(acts.filter((x) => x.at >= a && x.at < b).map((x) => x.personId)).size;
  const series = activity(buckets(now, days), acts, firstSeen);
  const active = activeBetween(since, end);
  const fresh = new Set(acts.filter((a) => a.at >= since && a.at < end && (firstSeen.get(a.personId) ?? a.at) >= since).map((a) => a.personId)).size;
  const activeBefore = activeBetween(before, since);

  const inWindow = joined.filter((p) => p.createdAt >= since);
  const signupsBefore = joined.filter((p) => p.createdAt >= before && p.createdAt < since).length;
  const count = (test: (p: (typeof inWindow)[number]) => boolean) => inWindow.filter(test).length;
  const funnel = [
    { step: "Signed up", count: inWindow.length },
    { step: "Linked Hackatime", count: count((p) => p.hackatimeLink !== null) },
    { step: "Created a project", count: count((p) => p.projects.length > 0) },
    { step: "Shipped", count: count((p) => p.projects.some((x) => x.firstShippedAt !== null || x.submittedAt !== null)) },
    { step: "Got approved", count: count((p) => p.projects.some((x) => x.status === "approved" || x.approvedMinutes > 0)) },
    { step: "Ordered", count: count((p) => p.shopOrders.length > 0) },
  ];

  const between = (dates: (Date | null)[], a: Date, b: Date) => dates.filter((d) => d !== null && d >= a && d < b).length;
  const made = referrals.map((r) => r.createdAt);
  const qualified = referrals.map((r) => r.qualifiedAt);

  return {
    funnel,
    signups: inWindow.length,
    signupsChange: change(inWindow.length, signupsBefore || null),
    active,
    activeChange: change(active, activeBefore || null),
    fresh,
    returning: active - fresh,
    series,
    retention: retention(joined.filter((p) => p.createdAt >= cohortStart), acts, now, weeks),
    levels: levelBands(approvedProjects),
    // Null until the program has a referral at all.
    referrals: referrals.length
      ? {
          made: between(made, since, end),
          qualified: between(qualified, since, end),
          madeChange: change(between(made, since, end), between(made, before, since) || null),
          series: buckets(now, days).map(({ from: a, to: b }) => ({ from: a, to: b, made: between(made, a, b), qualified: between(qualified, a, b) })),
        }
      : null,
  };
}

export type BuilderStats = Awaited<ReturnType<typeof loadBuilderStats>>;

export async function loadShopExtraStats(days: StatWindow, now: Date = new Date()) {
  const since = windowStart(now, days);
  const before = windowStart(since, days + 1);
  const end = endOfToday(now);
  const periods = buckets(now, days);
  const recent = { gte: before, lt: end };
  // A ledger row counts from when it was confirmed, or from when it was written if it never was pending.
  const ledgerSince = { OR: [{ confirmedAt: { gte: before, lt: end } }, { confirmedAt: null, createdAt: recent }] };
  const ledgerEarlier = { OR: [{ confirmedAt: { lt: before } }, { confirmedAt: null, createdAt: { lt: before } }] };

  const [orders, ledger, opening, staged, stuck, stock] = await Promise.all([
    db().shopOrder.findMany({
      where: { createdAt: recent, status: { not: "cancelled" } },
      select: { id: true, personId: true, createdAt: true, lines: { select: { quantity: true, item: { select: { kind: true, reservedForId: true } } } } },
    }),
    db().ledgerEntry.findMany({ where: { status: "confirmed", ...ledgerSince }, select: { kind: true, amountOre: true, createdAt: true, confirmedAt: true } }),
    db().ledgerEntry.aggregate({ where: { status: "confirmed", ...ledgerEarlier }, _sum: { amountOre: true } }),
    db().shopOrder.findMany({
      where: { status: { in: ["shipped", "delivered"] }, events: { some: { status: { in: ["shipped", "delivered"] }, at: recent } } },
      select: { personId: true, createdAt: true, events: { where: { status: { in: ["shipped", "delivered"] } }, select: { status: true, at: true }, orderBy: { at: "asc" } } },
    }),
    db().shopOrder.groupBy({ by: ["status"], where: { status: { in: ["placed", "packed"] }, createdAt: { lt: new Date(now.getTime() - STUCK_DAYS * DAY_MS) } }, _count: { _all: true } }),
    db().shopOptionStock.findMany({
      where: { stock: { lte: LOW_STOCK }, item: { active: true, deletedAt: null, reservedForId: null } },
      select: { option: true, stock: true, item: { select: { name: true } } },
      orderBy: [{ stock: "asc" }, { itemId: "asc" }, { option: "asc" }],
    }),
  ]);

  const rows = ledger.map((r) => ({ kind: r.kind, amountOre: r.amountOre, at: r.confirmedAt ?? r.createdAt }));
  const earlier = rows.filter((r) => r.at < since);
  const inWindow = rows.filter((r) => r.at >= since);
  const atSince = (opening._sum.amountOre ?? 0) + earlier.reduce((sum, r) => sum + r.amountOre, 0);
  // The oldest days of a weekly series that fall outside its periods still count towards what is held.
  const skipped = inWindow.filter((r) => r.at < periods[0]!.from).reduce((sum, r) => sum + r.amountOre, 0);
  const ore = oreSeries(periods, inWindow, atSince + skipped);
  const now_ = earnedAndSpent(inWindow);
  const then = earnedAndSpent(earlier);

  const current = orders.filter((o) => o.createdAt >= since);
  const previous = orders.length - current.length;
  const lines = current.flatMap((o) => o.lines.map((l) => ({ name: l.item.reservedForId ? "Personal items" : l.item.kind, orderId: o.id, personId: o.personId, quantity: l.quantity })));

  // Each stage counts in the window its closing event falls in.
  const spans = (a: Date, b: Date) => {
    const toShip: { personId: string; hours: number }[] = [];
    const toDeliver: { personId: string; hours: number }[] = [];
    for (const order of staged) {
      const shipped = order.events.find((e) => e.status === "shipped");
      const delivered = order.events.find((e) => e.status === "delivered");
      const hours = (x: Date, y: Date) => (y.getTime() - x.getTime()) / 3_600_000;
      if (shipped && shipped.at >= a && shipped.at < b) toShip.push({ personId: order.personId, hours: hours(order.createdAt, shipped.at) });
      if (shipped && delivered && delivered.at >= a && delivered.at < b) toDeliver.push({ personId: order.personId, hours: hours(shipped.at, delivered.at) });
    }
    return { toShip: medianSpan(toShip), toDeliver: medianSpan(toDeliver) };
  };
  const times = spans(since, end);
  const timesBefore = spans(before, since);
  const stuckBy = (status: string) => stuck.find((s) => s.status === status)?._count._all ?? 0;

  return {
    series: periods.map(({ from, to }, i) => ({ orders: current.filter((o) => o.createdAt >= from && o.createdAt < to).length, ...ore[i]! })),
    orders: current.length,
    ordersChange: change(current.length, previous || null),
    given: now_.earned,
    givenChange: change(now_.earned, then.earned || null),
    spent: now_.spent,
    spentChange: change(now_.spent, then.spent || null),
    outstanding: ore.at(-1)!.outstanding,
    categories: groupLines(lines),
    times,
    timesChange: { toShip: change(times.toShip, timesBefore.toShip), toDeliver: change(times.toDeliver, timesBefore.toDeliver) },
    stuck: { placed: stuckBy("placed"), packed: stuckBy("packed") },
    lowStock: stock.map((s) => ({ name: s.option ? `${s.item.name} (${s.option})` : s.item.name, stock: s.stock })),
  };
}

export type ShopExtraStats = Awaited<ReturnType<typeof loadShopExtraStats>>;

const CUSTOM = "Custom Orders";

type OrderLine = { quantity: number; unitOre: number; baseUnitOre: number | null; itemId: string; option: string; item: { name: string; kind: string; tracks: string[]; baseOre: number; reservedForId: string | null } };

/**
 * The line a Field Requisition went on, and the Ore it took off. Orders do not record either: it is one unit of an item of that track
 * costing REQUISITION_MIN_ORE or more, so the most discounted such single unit. What it saved is the gap to the other units of that item
 * on the order, or else REQUISITION_PERCENT of the base price.
 */
export function requisitionLine<L extends OrderLine>(lines: readonly L[], track: string): { line: L; saved: number } | null {
  const paid = (l: L) => l.unitOre / (l.baseUnitOre ?? l.item.baseOre);
  const [line] = lines.filter((l) => l.quantity === 1 && l.item.tracks.includes(track) && (l.baseUnitOre ?? l.item.baseOre) >= REQUISITION_MIN_ORE).sort((a, b) => paid(a) - paid(b));
  if (!line) return null;
  const rest = lines.find((l) => l !== line && l.itemId === line.itemId && l.option === line.option && l.unitOre > line.unitOre);
  const base = line.baseUnitOre ?? line.item.baseOre;
  const saved = rest ? rest.unitOre - line.unitOre : Math.min(Math.round((base * REQUISITION_PERCENT) / 100), Math.max(0, base - line.unitOre));
  return { line, saved };
}

type Held = { personId: string; track: Track; earned: number; used: number };

/** Field Requisitions earned, used and unused per track. A track, or the total, resting on under MIN_GROUP builders is withheld. */
export function requisitionHoldings(rows: readonly Held[]) {
  const sum = (of: readonly Held[]) => {
    const people = new Set(of.filter((r) => r.earned > 0 || r.used > 0).map((r) => r.personId)).size;
    if (safeCount(people) === null) return null;
    return {
      earned: of.reduce((n, r) => n + r.earned, 0),
      used: of.reduce((n, r) => n + r.used, 0),
      unused: of.reduce((n, r) => n + Math.max(0, r.earned - r.used), 0),
    };
  };
  return { total: sum(rows), tracks: TRACKS.map((track) => ({ track, values: sum(rows.filter((r) => r.track === track)) })) };
}

export async function loadRequisitionStats(days: StatWindow, now: Date = new Date()) {
  const since = windowStart(now, days);
  const before = windowStart(since, days + 1);
  const end = endOfToday(now);
  const recent = { gte: before, lt: end };
  // Given back means a cancelled shop order here; a cancelled Custom Order deletes its row.
  const standing = { OR: [{ orderId: null }, { order: { status: { not: "cancelled" } } }] };

  const [uses, shopOrders, held, credited] = await Promise.all([
    db().requisitionUse.findMany({
      where: { usedAt: recent, ...standing },
      select: {
        id: true,
        personId: true,
        track: true,
        usedAt: true,
        orderId: true,
        order: { select: { lines: { select: { quantity: true, unitOre: true, baseUnitOre: true, itemId: true, option: true, item: { select: { name: true, kind: true, tracks: true, baseOre: true, reservedForId: true } } } } } },
      },
    }),
    db().shopOrder.findMany({ where: { createdAt: recent, status: { not: "cancelled" } }, select: { createdAt: true, requisitions: { select: { id: true }, take: 1 } } }),
    db().requisitionUse.groupBy({ by: ["personId", "track"], where: standing, _count: { _all: true } }),
    creditedTrackMinutesForAll(db()),
  ]);

  const rows = uses.map((use) => {
    const found = use.order ? requisitionLine(use.order.lines, use.track) : null;
    const item = found?.line.item;
    // A personal item's name could say whose it is; a Custom Order's item is the builder's own words.
    const name = item ? (item.reservedForId ? "Personal items" : item.name) : use.orderId === null ? CUSTOM : "Not recorded";
    return { orderId: use.id, personId: use.personId, quantity: 1, name, kind: item?.kind ?? name, saved: found?.saved ?? 0, at: use.usedAt };
  });
  const current = rows.filter((r) => r.at >= since);
  const previous = rows.filter((r) => r.at < since);

  // Uses and Ore saved per name; a merged or hidden name never gets a row of its own.
  const ranked = (lines: typeof rows) => {
    const grouped = groupLines(lines);
    const buyers = (name: string) => new Set(lines.filter((l) => l.name === name).map((l) => l.personId)).size;
    return {
      hidden: grouped.hidden,
      rows: grouped.rows.map((row) => ({
        name: row.name,
        uses: row.units,
        saved: lines.filter((l) => (row.name === OTHER ? buyers(l.name) < MIN_GROUP : l.name === row.name)).reduce((n, l) => n + l.saved, 0),
      })),
    };
  };
  const savedBy = (of: typeof rows) => (safeCount(new Set(of.map((r) => r.personId)).size) === null ? null : of.reduce((n, r) => n + r.saved, 0));
  const share = (a: Date, b: Date) => {
    const of = shopOrders.filter((o) => o.createdAt >= a && o.createdAt < b);
    return of.length ? Math.round((of.filter((o) => o.requisitions.length > 0).length / of.length) * 100) : null;
  };

  const keys = new Map<string, Held>();
  const at = (personId: string, track: Track) => {
    const key = `${personId}\n${track}`;
    if (!keys.has(key)) keys.set(key, { personId, track, earned: 0, used: 0 });
    return keys.get(key)!;
  };
  const hours = new Map<string, TrackHours>();
  for (const row of credited) {
    const track = TRACKS.find((t) => t === row.track);
    if (!track) continue;
    const mine = hours.get(row.personId) ?? { Tools: 0, Systems: 0, Compute: 0, Hardware: 0 };
    mine[track] += row.minutes / 60;
    hours.set(row.personId, mine);
  }
  for (const [personId, mine] of hours) {
    const earned = requisitionsEarned(mine);
    for (const track of TRACKS) if (earned[track] > 0) at(personId, track).earned = earned[track];
  }
  for (const row of held) {
    const track = TRACKS.find((t) => t === row.track);
    if (track) at(row.personId, track).used = row._count._all;
  }

  const saved = savedBy(current);
  const orderShare = share(since, end);
  return {
    uses: current.length,
    usesChange: change(current.length, previous.length || null),
    saved,
    savedChange: change(saved, previous.length ? savedBy(previous) : null),
    orderShare,
    orderShareChange: change(orderShare, share(before, since)),
    series: buckets(now, days).map(({ from, to }) => ({ from, to, uses: current.filter((r) => r.at >= from && r.at < to).length })),
    items: ranked(current),
    categories: ranked(current.map((r) => ({ ...r, name: r.kind }))),
    holdings: requisitionHoldings([...keys.values()]),
  };
}

export type RequisitionStats = Awaited<ReturnType<typeof loadRequisitionStats>>;
