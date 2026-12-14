// A buyer's shipping address, from Hack Club Auth, for the fulfilment desk. Server only.
//
// Where it lives, and for how long (docs/development/erasure-inventory.md):
//   1. Sign-in: with LOADOUT_HCA_ADDRESS=on and the scope ticked on the HCA app page, the primary address is sealed (AES-256-GCM,
//      LOADOUT_PII_KEY) onto the new Session row. Signing out or the session expiring deletes it.
//   2. Placing an order: the session's sealed copy is copied onto the ShopOrder (shipTo), only when the session is the buyer's own.
//   3. Delivered or Cancelled: the order's copy is cleared in the same transaction that moves the status (orders-data.ts).
// Only the fulfiller holding the claim and owners may open it (lib/reviewer/access.ts canSeeBuyerDetails). Nothing here logs an address:
// failures are reported as "not available" with no detail.
import { decryptPIIWithRotation, encryptPII } from "@/reviewer-dash/lib/crypto";
import type { ShipTo } from "./hca";

export type { ShipTo };

// Sealed text for the database, or null when there is no address or no key (then nothing is stored at all).
export function sealShipTo(address: ShipTo | null, env: Record<string, string | undefined> = process.env): string | null {
  if (!address) return null;
  try {
    return encryptPII(JSON.stringify(address), env);
  } catch {
    return null;
  }
}

function isShipTo(value: unknown): value is ShipTo {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.name === "string" && typeof row.line1 === "string" && typeof row.city === "string" && typeof row.country === "string";
}

// The address, or null when there is none or it cannot be read (missing or rotated-away key, damaged value).
export function openShipTo(sealed: string | null | undefined, env: Record<string, string | undefined> = process.env): ShipTo | null {
  if (!sealed) return null;
  try {
    const parsed: unknown = JSON.parse(decryptPIIWithRotation(sealed, env).value);
    return isShipTo(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

// The lines a label prints, in order, without empty ones.
export function shipToLines(address: ShipTo): string[] {
  const cityLine = [address.city, address.region, address.postcode].filter(Boolean).join(", ");
  return [address.name, address.line1, address.line2 ?? "", cityLine, address.country].filter((line) => line.trim() !== "");
}
