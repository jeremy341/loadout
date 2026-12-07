// The shop change post: queues one channel post when the seed changed a catalog item. Server only. The text and the switch are in
// shop-posts.ts; the queue row is written by enqueueChannelPost in outbox-data.ts. The optional database client is resolved inside the try
// (enqueueChannelPost uses db() when none is passed), so a failure is logged and never thrown.
//
// API:
//   announceShopChanges(changes, env?, client?)   one "channel-post:shop" item when there is something to say; never throws
import { randomUUID } from "crypto";
import type { PrismaClient } from "../../generated/prisma/client";
import { channelPostKind } from "./channel-posts";
import { enqueueChannelPost } from "./outbox-data";
import { shopPostConfig, shopPostText, type ShopChanges } from "./shop-posts";

export async function announceShopChanges(
  changes: ShopChanges,
  env: Record<string, string | undefined> = process.env,
  client?: PrismaClient,
): Promise<void> {
  const config = shopPostConfig(env);
  if (!config) return;
  try {
    const text = shopPostText(changes);
    if (!text) return;
    const queued = await enqueueChannelPost(
      { topic: "shop", channelId: config.channelId, text, href: null, dedupeKey: `${channelPostKind("shop")}:${randomUUID()}` },
      client,
    );
    if (!queued.ok) console.warn("shop.post_not_queued");
  } catch {
    console.warn("shop.post_failed");
  }
}
