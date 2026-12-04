// The two tiers of elevated power, and the rule that separates them.
//
//   Admin  — SLACK_ADMIN_USER_IDS only. No table, no channel membership.
//   Helper — a row in hannes_helpers, or an admin.
//
// Channel membership grants nothing. Being in #loadout-help does not make
// someone able to resolve a ticket or accept a ship.

import { db } from "../db/client.js";
import { adminIds } from "../env.js";

/**
 * Helper rows change rarely and this is called on almost every message, so
 * lookups are cached briefly. A removal takes up to TTL to take effect; an
 * ADDITION is instant, which is the safe direction to be wrong in.
 */
const TTL_MS = 30_000;
let cache: { ids: Set<string>; at: number } | null = null;
let inflight: Promise<Set<string>> | null = null;

export async function helperIds(): Promise<Set<string>> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.ids;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const { data } = await db().from("hannes_helpers").select("slack_user_id");
      const ids = new Set((data || []).map((r: { slack_user_id: string }) => r.slack_user_id));
      cache = { ids, at: Date.now() };
      return ids;
    } catch (e) {
      // Fail closed: if the roster cannot be read, nobody is a helper beyond the
      // env admins. A database outage must not escalate anyone.
      console.error("[access] helper lookup failed, failing closed:", (e as Error).message);
      return new Set<string>();
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export async function isHelper(slackId: string | null | undefined): Promise<boolean> {
  if (!slackId) return false;
  if (adminIds().has(slackId)) return true;
  return (await helperIds()).has(slackId);
}

export function isAdmin(slackId: string | null | undefined): boolean {
  if (!slackId) return false;
  return adminIds().has(slackId);
}

/** Invalidate the helper cache after a add/remove so the change is immediate. */
export function forgetHelperCache(): void {
  cache = null;
}
