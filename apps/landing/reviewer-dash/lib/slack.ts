// Pixl resolves Slack ids to handles over the Slack API. LOADOUT has no Slack link: an id here is a Person id, a Slack id the bot
// stored, or a sample handle. The first two answer with the person's name from the database, so no page shows a raw id for a real
// person; anything else answers as itself. No network call. Direct messages and channel posts do nothing.
import { databaseConfigured, db } from "@/lib/platform/db";

export interface SlackUserProfile {
  id: string;
  handle: string | null;
  displayName: string | null;
  realName: string | null;
  avatarUrl: string | null;
}

export async function slackAvatars(): Promise<Map<string, string>> {
  return new Map();
}

export async function slackAvatarsFor(ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  void ids;
  return new Map();
}

// Names for the Person ids and Slack ids among these. A failed lookup leaves the ids, which is better than a failed page.
async function namesById(ids: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (ids.length === 0 || !databaseConfigured()) return names;
  try {
    const people = await db().person.findMany({
      where: { OR: [{ id: { in: ids } }, { slackId: { in: ids } }] },
      select: { id: true, slackId: true, displayName: true },
    });
    for (const person of people) {
      if (!person.displayName.trim()) continue;
      names.set(person.id, person.displayName);
      if (person.slackId) names.set(person.slackId, person.displayName);
    }
  } catch {
    // Keep the ids.
  }
  return names;
}

export async function slackHandles(
  ids: (string | null | undefined)[],
  opts?: { maxWaitMs?: number },
): Promise<Map<string, string>> {
  void opts;
  const wanted = [...new Set(ids.filter((id): id is string => !!id))];
  const names = await namesById(wanted);
  return new Map(wanted.map((id) => [id, names.get(id) ?? id]));
}

export async function slackHandle(id: string | null | undefined): Promise<string | null> {
  return id ? ((await slackHandles([id])).get(id) ?? id) : null;
}

export function warmSlackHandles(ids: (string | null | undefined)[]): void {
  void ids;
}

export async function getSlackUserProfile(id: string): Promise<SlackUserProfile | null> {
  void id;
  return null;
}

export async function postToChannel(channel: string, text: string): Promise<void> {
  void channel;
  void text;
}

export type PixoDmOutcome = "sent" | "offline" | "rejected";

export async function dmViaPixorpheus(slackUserId: string, text: string): Promise<PixoDmOutcome> {
  void slackUserId;
  void text;
  return "offline";
}

export const DM_EXCLUDED_SLACK_IDS = new Set<string>();

export async function dmUser(slackUserId: string, text: string): Promise<boolean> {
  void slackUserId;
  void text;
  return false;
}
