// The legal name Hack Club Auth gives, kept sealed (AES-256-GCM, LOADOUT_PII_KEY) for the YSWS submission record, as Pixl keeps
// it. Server only. Never logged, never shown to other builders, and never sent to the MCP or Slack.
import { decryptPIIWithRotation, encryptPII } from "./pii-crypto";

export type LegalName = { first: string; last: string };
type Env = Record<string, string | undefined>;

// null when there is no name or no key: nothing is stored unsealed.
export function sealLegalName(name: LegalName | null, env: Env = process.env): string | null {
  if (!name || (!name.first && !name.last)) return null;
  try {
    return encryptPII(JSON.stringify(name), env);
  } catch {
    return null;
  }
}

export function openLegalName(sealed: string | null | undefined, env: Env = process.env): LegalName | null {
  if (!sealed) return null;
  try {
    const value: unknown = JSON.parse(decryptPIIWithRotation(sealed, env).value);
    const { first, last } = (value ?? {}) as Record<string, unknown>;
    return typeof first === "string" && typeof last === "string" ? { first, last } : null;
  } catch {
    return null;
  }
}
