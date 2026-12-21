import { createHmac, timingSafeEqual } from "node:crypto";

// Ported from Pixl's lib/mcp/confirm.ts. Server-enforced "preview, then confirm" for write tools. A model (or a prompt-injected page
// it read) can set any flag it likes, so the confirm step is a short-lived token the server issued on the preview and only accepts
// back for exactly the same action by the same person. It is single-use: the tag of an applied token is the primary key of an
// McpConfirmUse row, and a second apply is refused.
//
// LOADOUT changes: the binding names Person ids (actorId, personId) where Pixl's names a Slack id and a player id, and the key is
// LOADOUT_MCP_CONFIRM_SECRET (./secret.ts) where Pixl's is SESSION_SECRET.

export const CONFIRM_TTL_MS = 5 * 60_000;

export interface ConfirmBinding {
  actorId: string;
  personId: string;
  mode: string;
  amount: number;
  reason: string;
}

function mac(secret: string, b: ConfirmBinding, exp: number): string {
  return createHmac("sha256", secret)
    .update(JSON.stringify([b.actorId, b.personId, b.mode, b.amount, b.reason, exp]))
    .digest("base64url");
}

export function signConfirm(secret: string, b: ConfirmBinding, nowMs: number): string {
  const exp = nowMs + CONFIRM_TTL_MS;
  return `${exp}.${mac(secret, b, exp)}`;
}

export function verifyConfirm(secret: string, token: string, b: ConfirmBinding, nowMs: number): boolean {
  const dot = token.indexOf(".");
  if (dot < 1) return false;
  const exp = Number(token.slice(0, dot));
  if (!Number.isSafeInteger(exp) || exp < nowMs || exp > nowMs + CONFIRM_TTL_MS) return false;
  const given = Buffer.from(token.slice(dot + 1));
  const want = Buffer.from(mac(secret, b, exp));
  return given.length === want.length && timingSafeEqual(given, want);
}

// Short stable id of a token, stored in McpConfirmUse to make it single-use.
export function confirmTag(token: string): string {
  return token.slice(token.indexOf(".") + 1, token.indexOf(".") + 17).replace(/[^A-Za-z0-9_-]/g, "x");
}
