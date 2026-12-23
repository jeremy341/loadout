// Queues shop channel posts: catalog changes (the seed, or an owner showing or hiding an item) and the shop-wide sale. Server only.
// The wording for changes and the on/off switch are in shop-posts.ts. Posts go to the shop channel only, never to a person. Each
// call is one post with its own dedupe key, so callers call once per committed change. A failure is logged and never thrown.
//
// API:
//   announceShopChanges(changes, env?, client?)   posts when something changed
//   announceShopSale(sale, env?)                  posts when the sale starts or changes (a sale) or ends (null)
import { randomUUID } from "crypto";
import type { PrismaClient } from "../../generated/prisma/client";
import { channelPostKind } from "./channel-posts";
import { enqueueChannelPost } from "./outbox-data";
import { shopPostConfig, shopPostText, type ShopChanges } from "./shop-posts";

type Env = Record<string, string | undefined>;

// compose runs inside the try, so bad input is logged like a failed write. enqueueChannelPost uses db() when no client is passed.
async function queueShopPost(env: Env, compose: () => string | null, client?: PrismaClient): Promise<void> {
  const config = shopPostConfig(env);
  if (!config) return;
  try {
    const text = compose();
    if (!text) return;
    const dedupeKey = `${channelPostKind("shop")}:${randomUUID()}`;
    const queued = await enqueueChannelPost({ topic: "shop", channelId: config.channelId, text, href: null, dedupeKey }, client);
    if (!queued.ok) console.warn("shop.post_not_queued");
  } catch {
    console.warn("shop.post_failed");
  }
}

function saleText(sale: { percent: number; endsAt: Date | null } | null): string {
  if (!sale) return "The shop-wide sale is over.";
  const ends = sale.endsAt ? ` It ends ${sale.endsAt.toISOString().slice(0, 16).replace("T", " ")} UTC.` : "";
  return `Shop sale: ${sale.percent}% off every item.${ends} All prices are provisional.`;
}

export function announceShopChanges(changes: ShopChanges, env: Env = process.env, client?: PrismaClient): Promise<void> {
  return queueShopPost(env, () => shopPostText(changes), client);
}

export function announceShopSale(sale: { percent: number; endsAt: Date | null } | null, env: Env = process.env): Promise<void> {
  return queueShopPost(env, () => saleText(sale));
}
