import type { Prisma } from "../generated/prisma/client";
import { db } from "./db";

// Flags the platform knows about: the owner's Flags page lists these and only these. A flag with no stored row is off. Add a flag in the
// same change as the code that reads it, so no switch is ever offered that does nothing.
export const KNOWN_FLAGS = {
  "shop-ordering": "Real shop ordering",
} as const;

export type FlagName = keyof typeof KNOWN_FLAGS;

// `name in KNOWN_FLAGS` also matches Object.prototype keys such as "toString", which would pass a form field straight into
// writeFlag as a description. Check own keys only, at every boundary that accepts a flag name.
export function isKnownFlag(name: string): name is FlagName {
  return Object.hasOwn(KNOWN_FLAGS, name);
}

export const FLAG_CACHE_MS = 30_000;

type Loader = (name: string) => Promise<boolean>;

// Reads a flag through a short in-process cache, so pages do not query the table on every request.
export function createFlagReader(load: Loader, ttlMs = FLAG_CACHE_MS, now: () => number = Date.now) {
  const cache = new Map<string, { value: boolean; at: number }>();
  return {
    async isOn(name: string): Promise<boolean> {
      const hit = cache.get(name);
      if (hit && now() - hit.at < ttlMs) return hit.value;
      const value = await load(name);
      cache.set(name, { value, at: now() });
      return value;
    },
    forget(name: string) {
      cache.delete(name);
    },
  };
}

const reader = createFlagReader(async (name) => {
  const row = await db().featureFlag.findUnique({ where: { name } });
  return row?.enabled ?? false;
});

// The one reader of flags. A failed read throws; the caller decides what that means for its own flag.
export function isFlagOn(name: FlagName): Promise<boolean> {
  return reader.isOn(name);
}

// Called inside the staff write transaction.
export function writeFlag(name: FlagName, enabled: boolean, tx: Prisma.TransactionClient) {
  return tx.featureFlag.upsert({
    where: { name },
    create: { name, enabled, description: KNOWN_FLAGS[name] },
    update: { enabled },
  });
}

// Called after the transaction commits, so the next read sees the new value.
export function forgetFlag(name: FlagName): void {
  reader.forget(name);
}
