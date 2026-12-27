// The builders with their project and violation counts and active ban.
async function withMarks(users: (UserRow & { live: boolean })[]): Promise<PlayerListRow[]> {
  const marks = await builderMarks(users.map((u) => u.id));
  const counts = await countBuilderProjects(users.filter((u) => u.live).map((u) => u.id));
  return users.map((u) => ({
    ...u,
    projectCount: u.live ? (counts.get(u.id) ?? 0) : PROJECTS.filter((p) => p.user_id === u.id).length,
    violationCount: marks.violations.get(u.id) ?? 0,
    activeBan: marks.bans.find((b) => b.user_id === u.id && banIsActive(b)) ?? null,
  }));
}

// One page of the Builders list: the sample builders (sample mode only) and the accounts, newest first. The total is a count, and only
// the rows that can reach the page are read.
import { sampleShipsOn } from "./real";
import { pageSlot, type Paged } from "./paging";
import { PROJECTS } from "./sample/index";
import { activeBans, builderMarks } from "./sample/moderation";
import { banIsActive } from "./sample/people";
import { playerRows } from "./sample/people-data";
import { countAccountsByName, countBuilderProjects, countLiveAccounts, listAccountsByName, listLiveAccounts } from "./sample/people-live";
import type { BanRow, UserRow } from "./db";

// Far more bans than the program will hold; it only keeps the read bounded.
const BANNED_LIMIT = 10_000;

export type PlayerListRow = UserRow & { live: boolean; projectCount: number; violationCount: number; activeBan: BanRow | null };

export async function pagePlayers(query: string | undefined, page: string | undefined, per = 25, bannedOnly = false): Promise<Paged<PlayerListRow> & { mixed: boolean }> {
  // Filtered before counting and paging, so the total and the pages are of banned builders only.
  const ids = bannedOnly ? [...new Set((await activeBans(BANNED_LIMIT)).rows.map((ban) => ban.user_id))] : undefined;
  const needle = (query ?? "").replace(/[,()%*\\]/g, " ").trim().toLowerCase();
  const sample = (sampleShipsOn() ? playerRows() : [])
    .filter((u) => !ids || ids.includes(u.id))
    .filter((u) => !needle || u.display_name.toLowerCase().includes(needle) || u.real_name.toLowerCase().includes(needle))
    .map((u) => ({ ...u, live: false }));
  const accountTotal = await countLiveAccounts(needle, ids);
  const slot = pageSlot(page, sample.length + accountTotal, per);
  let users: (UserRow & { live: boolean })[];
  if (sample.length === 0) {
    users = (await listLiveAccounts(needle, { skip: slot.skip, take: per, ids })).map((u) => ({ ...u, live: true }));
  } else {
    // The two lists are merged by join date, so the accounts are read from the top down to the end of this page.
    const accounts = (await listLiveAccounts(needle, { take: slot.skip + per, ids })).map((u) => ({ ...u, live: true }));
    users = [...sample, ...accounts].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(slot.skip, slot.skip + per);
  }
  return { ...slot, mixed: sample.length > 0 && accountTotal > 0, rows: await withMarks(users) };
}

// Builders whose handle contains the text, newest first, for the MCP tool: the first `limit` and how many match in all. Only the
// handle is matched, so a search over MCP cannot be used to look a person up by their legal name. Sample builders have no handle
// apart from their display name, which is made up.
export async function findPlayers(query: string, limit: number): Promise<{ rows: PlayerListRow[]; total: number }> {
  const needle = query.trim().toLowerCase();
  const sample = (sampleShipsOn() ? playerRows() : []).filter((u) => u.display_name.toLowerCase().includes(needle)).map((u) => ({ ...u, live: false }));
  const [accountTotal, accounts] = await Promise.all([countAccountsByName(needle), listAccountsByName(needle, limit)]);
  const users = [...sample, ...accounts.map((u) => ({ ...u, live: true }))].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit);
  return { total: sample.length + accountTotal, rows: await withMarks(users) };
}
