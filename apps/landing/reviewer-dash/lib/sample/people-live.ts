// Real builder accounts for the Builders pages. The moderation, order, report and project rows carry the Person id (a cuid), while the
// sample builders of ./people-data.ts are u-<handle>. The builder page used to know only the sample ones, so every link for a real
// person ended in a 404. These functions read the account by the same keys the moderation actions already accept (builderTarget in
// app/actions-people.ts and impersonate.ts): the Person id, or the lower-case handle with an optional u- prefix.
//
// Nothing here writes. With no database configured, or when the database cannot be reached, every function answers "nothing", so the
// sample builders keep working exactly as before. A real person's projects are the ships the review desk holds (lib/real.ts); drafts
// that were never shipped are not on the desk and are not listed.
import { databaseConfigured, db } from "@/lib/platform/db";
import type { ProjectRow, UserRow } from "../db";

// The most accounts the list appends. The list is searchable, so a larger team narrows it with the search box.
export const LIVE_PLAYER_LIMIT = 300;

const KEY_RE = /^[A-Za-z0-9_.-]{1,64}$/;

export type AccountKey = { id: string; handle: string };

// The id and handle to look an account up by, from the address segment. Anything with other characters is not an account key.
export function accountKey(raw: string): AccountKey | null {
  const key = raw.trim();
  if (!KEY_RE.test(key)) return null;
  return { id: key, handle: key.toLowerCase().replace(/^u-/, "") };
}

export type AccountRecord = {
  id: string;
  displayName: string;
  email: string | null;
  handle: string | null;
  slackId: string | null;
  createdAt: Date;
  birthday: Date | null;
};

// The desk's builder row for an account. Personal details a final reviewer is shielded from (legal name, address) are not read at all.
export function accountToUserRow(account: AccountRecord): UserRow {
  return {
    id: account.id,
    oauth_provider: "loadout",
    oauth_id: account.id,
    display_name: account.displayName,
    real_name: "",
    first_name: "",
    last_name: "",
    email: account.email,
    avatar_url: null,
    skin: "",
    slack_id: account.slackId,
    pixels: 0,
    created_at: account.createdAt.toISOString(),
    birthday: account.birthday ? account.birthday.toISOString().slice(0, 10) : null,
    address_line1: "",
    address_line2: "",
    address_city: "",
    address_state: "",
    address_country: "",
    address_postal: "",
  };
}

const SELECT = { id: true, displayName: true, email: true, handle: true, slackId: true, createdAt: true, birthday: true } as const;

// The account an address segment names, or null. Never throws: a database that cannot be reached reads as "no such account".
export async function liveAccount(raw: string): Promise<UserRow | null> {
  const key = accountKey(raw);
  if (!key || !databaseConfigured()) return null;
  try {
    const found = await db().person.findFirst({ where: { OR: [{ id: key.id }, { handle: key.handle }] }, select: SELECT });
    return found ? accountToUserRow(found) : null;
  } catch {
    return null;
  }
}

// Accounts for the list, newest first, narrowed by the search words when there are any.
export async function listLiveAccounts(needle: string): Promise<UserRow[]> {
  if (!databaseConfigured()) return [];
  try {
    const rows = await db().person.findMany({
      where: needle
        ? { OR: [{ displayName: { contains: needle, mode: "insensitive" } }, { handle: { contains: needle, mode: "insensitive" } }] }
        : undefined,
      orderBy: { createdAt: "desc" },
      take: LIVE_PLAYER_LIMIT,
      select: SELECT,
    });
    return rows.map(accountToUserRow);
  } catch {
    return [];
  }
}

// The ships the desk holds, grouped by owner. Empty when the desk cannot be read.
export async function liveProjectsByOwner(): Promise<Map<string, ProjectRow[]>> {
  const byOwner = new Map<string, ProjectRow[]>();
  try {
    // Imported here so the pure helpers above load without the review desk's data layer (the unit tests rely on that).
    const { loadReal } = await import("../real");
    for (const project of (await loadReal()).projects) {
      const list = byOwner.get(project.user_id) ?? [];
      list.push(project);
      byOwner.set(project.user_id, list);
    }
  } catch {
    // The list still shows the accounts; their project counts read as zero.
  }
  return byOwner;
}
