// One page of the Builders list: the sample builders (sample mode only) and the accounts, newest first. The total is a count, and only
// the rows that can reach the page are read.
import { loadReal, sampleShipsOn } from "./real";
import { pageSlot, type Paged } from "./paging";
import { PROJECTS } from "./sample/index";
import { builderMarks } from "./sample/moderation";
import { banIsActive } from "./sample/people";
import { playerRows } from "./sample/people-data";
import { countLiveAccounts, listLiveAccounts } from "./sample/people-live";
import type { BanRow, UserRow } from "./db";

export type PlayerListRow = UserRow & { live: boolean; projectCount: number; violationCount: number; activeBan: BanRow | null };

export async function pagePlayers(query: string | undefined, page: string | undefined, per = 25): Promise<Paged<PlayerListRow> & { mixed: boolean }> {
  const needle = (query ?? "").replace(/[,()%*\\]/g, " ").trim().toLowerCase();
  const sample = (sampleShipsOn() ? playerRows() : [])
    .filter((u) => !needle || u.display_name.toLowerCase().includes(needle) || u.real_name.toLowerCase().includes(needle))
    .map((u) => ({ ...u, live: false }));
  const accountTotal = await countLiveAccounts(needle);
  const slot = pageSlot(page, sample.length + accountTotal, per);
  let users: (UserRow & { live: boolean })[];
  if (sample.length === 0) {
    users = (await listLiveAccounts(needle, { skip: slot.skip, take: per })).map((u) => ({ ...u, live: true }));
  } else {
    // The two lists are merged by join date, so the accounts are read from the top down to the end of this page.
    const accounts = (await listLiveAccounts(needle, { take: slot.skip + per })).map((u) => ({ ...u, live: true }));
    users = [...sample, ...accounts].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(slot.skip, slot.skip + per);
  }
  const marks = await builderMarks(users.map((u) => u.id));
  const shipped = new Map<string, number>();
  if (users.some((u) => u.live)) for (const project of (await loadReal()).projects) shipped.set(project.user_id, (shipped.get(project.user_id) ?? 0) + 1);
  return {
    ...slot,
    mixed: sample.length > 0 && accountTotal > 0,
    rows: users.map((u) => ({
      ...u,
      projectCount: u.live ? (shipped.get(u.id) ?? 0) : PROJECTS.filter((p) => p.user_id === u.id).length,
      violationCount: marks.violations.get(u.id) ?? 0,
      activeBan: marks.bans.find((b) => b.user_id === u.id && banIsActive(b)) ?? null,
    })),
  };
}
