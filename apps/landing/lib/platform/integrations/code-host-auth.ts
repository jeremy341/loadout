// GitHub webhook configuration and signature verification over the raw body.
import { createHmac, timingSafeEqual } from "node:crypto";
import { WEBHOOK_MIN_SECRET_LENGTH } from "./webhook-signature";

export const CODE_HOST_SIGNATURE_HEADER = "x-hub-signature-256";
export const CODE_HOST_EVENT_HEADER = "x-github-event";
export const CODE_HOST_DELIVERY_HEADER = "x-github-delivery";
export const CODE_HOST_MAX_BODY_BYTES = 512 * 1024;

const SIGNATURE = /^sha256=[0-9a-f]{64}$/;
const DELIVERY = /^[A-Za-z0-9-]{8,80}$/;
const CHANNEL = /^[CG][A-Z0-9]{8,20}$/;
const SWITCH_ON = "on";

export function codeHostSettings(env: Record<string, string | undefined> = process.env): { secret: string; channelId: string } | null {
  if (env.LOADOUT_CODE_HOST_NOTICES !== SWITCH_ON) return null;
  const secret = (env.LOADOUT_CODE_HOST_SECRET ?? "").trim();
  const channelId = (env.LOADOUT_CODE_HOST_CHANNEL_ID ?? "").trim();
  if (secret.length < WEBHOOK_MIN_SECRET_LENGTH || !CHANNEL.test(channelId)) return null;
  return { secret, channelId };
}

export function verifyCodeHostSignature(input: { secret: string; signature: string | null; body: Uint8Array }): boolean {
  if (input.secret.length < WEBHOOK_MIN_SECRET_LENGTH) return false;
  if (input.signature === null || !SIGNATURE.test(input.signature)) return false;
  const expected = Buffer.from(`sha256=${createHmac("sha256", input.secret).update(input.body).digest("hex")}`);
  return timingSafeEqual(expected, Buffer.from(input.signature));
}

export function deliveryIdOf(raw: string | null): string | null {
  return raw !== null && DELIVERY.test(raw) ? raw : null;
}
