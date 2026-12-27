// The moderation reads of the reviewer site's db adapter (bans, ban log, ban proposals, violations, reports).
// Same names and return shapes as Pixl's lib/db.ts. The rows come from the database (lib/platform/moderation-data.ts). The sample rows
// in ./moderation-data.ts show only in development, when the database is missing or the table is empty (usesSampleRows). Production
// returns what the database holds, even an empty list. Re-exported from lib/db.ts.
import type { BanRow, ViolationRow } from "../db";
import { databaseConfigured } from "@/lib/platform/db";
import * as live from "@/lib/platform/moderation-data";
import { pageRows, type Paged } from "../paging";
import { usesSampleRows, type ReportPageFilter } from "@/lib/platform/moderation-rules";
import type { CountedTable } from "@/lib/platform/moderation-data";
import { readViewer } from "@/lib/platform/session";
import {
  allBanLog,
  allBans,
  allProposals,
  allReports,
  allViolations,
  knownPlayers,
  RULE_KINDS,
  ruleSlug,
  type BanLogRow,
  type BanProposalRow,
  type ReportRow,
} from "./moderation-data";

export type { BanLogRow, BanProposalRow, ReportRow } from "./moderation-data";

// The real rows when the database holds them. The sample only when usesSampleRows says so (development, no database or an empty table).
async function sampleFallbackFor(table: CountedTable, configured: boolean): Promise<boolean> {
  if (process.env.NODE_ENV !== "development") return false;
  const tableEmpty = configured ? (await live.countRows(table)) === 0 : true;
  return usesSampleRows({ nodeEnv: process.env.NODE_ENV, databaseConfigured: configured, tableEmpty });
}

async function rowsOr<T>(table: live.CountedTable, real: () => Promise<T[]>, sample: () => T[]): Promise<T[]> {
  const configured = databaseConfigured();
  if (await sampleFallbackFor(table, configured)) return sample();
  return configured ? real() : [];
}

// The bans for these builders, for the list's status column; the caller still checks banIsActive. Read by person, so a ban older
// than any list's page is not missed.
export async function listActiveBans(userIds: readonly string[]): Promise<BanRow[]> {
  const wanted = new Set(userIds);
  return (await rowsOr("ban", () => live.listActiveBanRows(userIds), () => allBans().filter((b) => wanted.has(b.user_id)))) as BanRow[];
}

export async function pageBans(page?: string): Promise<Paged<BanRow>> {
  const configured = databaseConfigured();
  if (await sampleFallbackFor("ban", configured)) return pageRows(allBans() as BanRow[], page);
  return configured ? ((await live.pageBanRows(page)) as Paged<BanRow>) : pageRows<BanRow>([], page);
}

// The bans in force now, newest first, with how many there are.
export async function activeBans(limit: number): Promise<{ rows: BanRow[]; total: number }> {
  const configured = databaseConfigured();
  const sample = await sampleFallbackFor("ban", configured);
  if (!sample && configured) return (await live.activeBanRows(limit)) as { rows: BanRow[]; total: number };
  const now = Date.now();
  const active = (sample ? (allBans() as BanRow[]) : []).filter((b) => !b.lifted_at && (!b.expires_at || Date.parse(b.expires_at) > now));
  return { rows: active.slice(0, limit), total: active.length };
}

export async function pageBanLog(page?: string): Promise<Paged<BanLogRow>> {
  const configured = databaseConfigured();
  if (await sampleFallbackFor("modAction", configured)) return pageRows(allBanLog(), page);
  return configured ? live.pageBanLogRows(page) : pageRows<BanLogRow>([], page);
}

export async function listBanLog(limit = 100): Promise<BanLogRow[]> {
  return rowsOr("modAction", () => live.listBanLogRows(limit), () => allBanLog().slice(0, limit));
}

// One page of the ban proposals waiting on a different owner.
export async function pageBanProposals(page?: string): Promise<Paged<BanProposalRow>> {
  const configured = databaseConfigured();
  if (await sampleFallbackFor("proposal", configured)) return pageRows(allProposals().filter((p) => p.status === "pending"), page);
  return configured ? live.pageOpenProposalRows(page) : pageRows<BanProposalRow>([], page);
}

export async function getBanProposal(id: number): Promise<BanProposalRow | null> {
  const rows = await rowsOr(
    "proposal",
    async () => {
      const row = await live.getBanProposalRow(id);
      return row ? [row] : [];
    },
    () => allProposals().filter((p) => p.id === id),
  );
  return rows[0] ?? null;
}

export async function listViolations(limit = 100): Promise<ViolationRow[]> {
  return (await rowsOr("violation", () => live.listViolationRows(limit), () => allViolations().slice(0, limit))) as ViolationRow[];
}

export async function pageReports(status: ReportPageFilter, page?: string, per?: number): Promise<live.ReportPage> {
  const configured = databaseConfigured();
  const sample = await sampleFallbackFor("report", configured);
  if (!sample && configured) return live.pageReportRows(status, page, per);
  const all = sample ? allReports() : [];
  const tally = (key: (row: ReportRow) => string) => {
    const counts = new Map<string, number>();
    for (const row of all) counts.set(key(row), (counts.get(key(row)) ?? 0) + 1);
    return counts;
  };
  return {
    ...pageRows(status === "all" ? all : all.filter((row) => row.status === status), page, per),
    open: all.filter((row) => row.status === "open").length,
    all: all.length,
    targetCounts: tally((row) => row.target_id),
    reporterCounts: tally((row) => row.reporter_id),
  };
}

// One page of the violations. `rule` is a tab's slug ("all" for every one); the counts are per slug, over every violation.
export async function pageViolations(options: { rule: string; query: string; page?: string }): Promise<Paged<ViolationRow> & { counts: Map<string, number>; all: number }> {
  const query = options.query.trim().toLowerCase();
  const wanted = (kind: string) => options.rule === "all" || ruleSlug(kind) === options.rule;
  const configured = databaseConfigured();
  const sample = await sampleFallbackFor("violation", configured);
  let found: Paged<ViolationRow>;
  let kindCounts: { kind: string; count: number }[];
  if (!sample && configured) {
    const real = await live.pageViolationRows({ kinds: wanted, query, page: options.page });
    found = real as Paged<ViolationRow>;
    kindCounts = real.kindCounts;
  } else {
    const all = (sample ? allViolations() : []) as ViolationRow[];
    kindCounts = all.map((row) => ({ kind: row.kind, count: 1 }));
    found = pageRows(
      all.filter(
        (v) => wanted(v.kind) && (!query || (v.users?.display_name || "").toLowerCase().includes(query) || (v.content ?? "").toLowerCase().includes(query)),
      ),
      options.page,
    );
  }
  const counts = new Map<string, number>(RULE_KINDS.map((name) => [ruleSlug(name), 0]));
  for (const row of kindCounts) counts.set(ruleSlug(row.kind), (counts.get(ruleSlug(row.kind)) ?? 0) + row.count);
  return { ...found, counts, all: kindCounts.reduce((sum, row) => sum + row.count, 0) };
}

// Violation counts and active bans for one page of builders. Sample builders match no database row once the tables have rows.
export async function builderMarks(ids: string[]): Promise<{ violations: Map<string, number>; bans: BanRow[] }> {
  const configured = databaseConfigured();
  const [sample, bans] = await Promise.all([sampleFallbackFor("violation", configured), listActiveBans(ids)]);
  const violations = configured ? await live.violationCountsFor(ids) : new Map<string, number>();
  if (sample) for (const v of allViolations()) violations.set(v.user_id, (violations.get(v.user_id) ?? 0) + 1);
  return { violations, bans };
}

// Opening a report records the reviewer who opened it (ReportViewer), when there is a signed-in person to record.
export async function getReport(id: number): Promise<ReportRow | null> {
  const rows = await rowsOr(
    "report",
    async () => {
      const row = await live.getReportRow(id);
      if (!row) return [];
      const viewer = await readViewer();
      if (viewer) await live.markReportViewed(id, viewer.id);
      return [row];
    },
    () => allReports().filter((r) => r.id === id),
  );
  return rows[0] ?? null;
}

// How many reports a target has received and a reporter has filed.
export async function reportCounts(targetId: string, reporterId: string): Promise<{ againstTarget: number; byReporter: number }> {
  const [counts] = await rowsOr(
    "report",
    async () => [await live.reportCountsFor(targetId, reporterId)],
    () => {
      const all = allReports();
      return [
        {
          againstTarget: all.filter((r) => r.target_id === targetId).length,
          byReporter: all.filter((r) => r.reporter_id === reporterId).length,
        },
      ];
    },
  );
  return counts ?? { againstTarget: 0, byReporter: 0 };
}

// The player page's moderation rows for one builder: bans, the ban log, violations and open proposals. The database rows when their table
// has rows; the sample rows for this builder in development when the table is empty. A sample builder id never matches a database row,
// so a sample builder reads nothing once the table has rows.
export async function moderationForPlayer(userId: string): Promise<{
  bans: BanRow[];
  actions: BanLogRow[];
  violations: ViolationRow[];
  proposals: BanProposalRow[];
}> {
  const [bans, actions, violations, proposals] = await Promise.all([
    rowsOr<BanRow>(
      "ban",
      async () => (await live.listBanRowsFor(userId)) as BanRow[],
      () => allBans().filter((b) => b.user_id === userId) as BanRow[],
    ),
    rowsOr<BanLogRow>(
      "modAction",
      () => live.listBanLogRowsFor(userId),
      () => allBanLog().filter((row) => row.user_id === userId),
    ),
    rowsOr<ViolationRow>(
      "violation",
      async () => (await live.listViolationRowsFor(userId)) as ViolationRow[],
      () => allViolations().filter((v) => v.user_id === userId) as ViolationRow[],
    ),
    rowsOr<BanProposalRow>(
      "proposal",
      () => live.listOpenProposalRowsFor(userId),
      () => allProposals().filter((p) => p.user_id === userId && p.status === "pending"),
    ),
  ]);
  return { bans, actions, violations, proposals };
}

// Reports against anything this builder owns (the Players page lists them against the builder), one page at a time.
export async function reportsAgainstOwner(ownerId: string, page?: string): Promise<Paged<ReportRow> & { open: number }> {
  const configured = databaseConfigured();
  const sample = await sampleFallbackFor("report", configured);
  if (!sample && configured) return live.pageReportRowsAgainstOwner(ownerId, page);
  const all = sample ? allReports().filter((r) => r.target_id === ownerId) : [];
  return { ...pageRows(all, page), open: all.filter((r) => r.status === "open").length };
}

// The notify page's typeahead reads this (see app/actions-moderation.ts, searchPlayers). Still sample data: nothing is sent.
export function listNotifyPlayers() {
  return knownPlayers();
}
