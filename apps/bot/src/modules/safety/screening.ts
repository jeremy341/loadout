// Attribute screened history to its own author and suppress repeats.
import type { Safeguard, Screen, ScreenKind } from "../../contracts/safety";

export type ThreadMessage = { ts?: string; user?: string; text?: string };

export type Seen = { has(key: string): boolean; add(key: string): void };

export function createSeen(max = 500): Seen {
  const keys = new Set<string>();
  return {
    has: (key) => keys.has(key),
    add(key) {
      keys.add(key);
      if (keys.size > max) {
        const oldest = keys.values().next().value;
        if (oldest !== undefined) keys.delete(oldest);
      }
    },
  };
}

export const messageKey = (channel: string, ts: string): string => `${channel}:${ts}`;

export type ScreeningDeps = { screen: Screen; safeguard?: Safeguard; seen: Seen };

// Earlier thread lines come from anyone in the thread, and most were never screened (they did not address the bot). A line
// that hits is dropped from what the model sees and reported once for its author and timestamp. The bot's own lines pass.
export async function screenContext(
  messages: readonly ThreadMessage[],
  deps: ScreeningDeps & { channel: string; botUserId: string },
): Promise<ThreadMessage[]> {
  const kept: ThreadMessage[] = [];
  for (const message of messages) {
    if (message.user === deps.botUserId) {
      kept.push(message);
      continue;
    }
    const result = deps.screen(message.text ?? "");
    if (!result.hit) {
      kept.push(message);
      continue;
    }
    await reportContextHit(message, result.kind, deps);
  }
  return kept;
}

async function reportContextHit(message: ThreadMessage, kind: ScreenKind, deps: ScreeningDeps & { channel: string }): Promise<void> {
  if (!message.user || !message.ts) return;
  const key = messageKey(deps.channel, message.ts);
  if (deps.seen.has(key)) return;
  deps.seen.add(key);
  await deps.safeguard?.handle({ userId: message.user, channelId: deps.channel, messageTs: message.ts, dm: false, kind });
}
