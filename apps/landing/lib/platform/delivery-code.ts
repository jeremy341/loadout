// The link or code of a no-parcel delivery (grants, credits, licences). Server only. It is a secret, worth money to whoever holds it:
// sealed with LOADOUT_PII_KEY on the order row, opened only for the buyer's own order page, and never logged, audited, exported or
// put in a notice. Without a key nothing is stored and the delivery is refused. Failures say nothing about the value.
import { decryptPIIWithRotation, encryptPII } from "./pii-crypto";

export const DELIVERY_VALUE_MAX = 500;
export const DELIVERY_NOTE_MAX = 300;

export type Delivery = { value: string | null; note: string | null };
export type DeliveryCheck = { ok: true; value: Delivery } | { ok: false; message: string };

// One link or code, and an optional sentence on how to use it.
export function checkDelivery(input: { value: unknown; note?: unknown }): DeliveryCheck {
  const value = typeof input.value === "string" ? input.value.trim() : "";
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (!value) return { ok: false, message: "Enter the link or code to send." };
  if (value.length > DELIVERY_VALUE_MAX) return { ok: false, message: `A link or code is at most ${DELIVERY_VALUE_MAX} characters.` };
  if (note.length > DELIVERY_NOTE_MAX) return { ok: false, message: `Keep the note under ${DELIVERY_NOTE_MAX} characters.` };
  return { ok: true, value: { value, note: note || null } };
}

export function sealDelivery(delivery: Delivery, env: Record<string, string | undefined> = process.env): string | null {
  try {
    return encryptPII(JSON.stringify(delivery), env);
  } catch {
    return null;
  }
}

export function openDelivery(sealed: string | null | undefined, env: Record<string, string | undefined> = process.env): Delivery | null {
  if (!sealed) return null;
  try {
    const parsed = JSON.parse(decryptPIIWithRotation(sealed, env).value) as Partial<Delivery>;
    return { value: typeof parsed.value === "string" ? parsed.value : null, note: typeof parsed.note === "string" ? parsed.note : null };
  } catch {
    return null;
  }
}

// Only an https address is offered as a link; anything else is shown as text to copy.
export function isDeliveryLink(value: string): boolean {
  return /^https:\/\/\S+$/.test(value) && URL.canParse(value);
}
