// A builder's birth date from Hack Club Auth, kept sealed (AES-256-GCM, LOADOUT_PII_KEY) as Pixl keeps it. Server only. Used for the
// age flag on the desk and the YSWS submission record. Never logged, never shown to other builders, never sent to the MCP or Slack.
import { decryptPIIWithRotation, encryptPII } from "./pii-crypto";

type Env = Record<string, string | undefined>;

// "YYYY-MM-DD" for a real calendar day between 1900 and now, else null.
export function parseBirthday(value: unknown, now: Date = new Date()): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return null;
  const day = value.trim();
  const date = new Date(`${day}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day) return null;
  return date.getUTCFullYear() >= 1900 && date <= now ? day : null;
}

// null when there is no date or no key: nothing is stored unsealed.
export function sealBirthday(day: string | null | undefined, env: Env = process.env): string | null {
  const parsed = parseBirthday(day);
  if (!parsed) return null;
  try {
    return encryptPII(parsed, env);
  } catch {
    return null;
  }
}

function openBirthday(sealed: string, env: Env): Date | null {
  try {
    const day = parseBirthday(decryptPIIWithRotation(sealed, env).value);
    return day ? new Date(`${day}T00:00:00.000Z`) : null;
  } catch {
    return null;
  }
}

// The stored birth date at midnight UTC: the sealed one, else what the older plain column still holds.
export function birthdayOf(row: { birthday?: Date | null; sealedBirthday?: string | null }, env: Env = process.env): Date | null {
  return (row.sealedBirthday ? openBirthday(row.sealedBirthday, env) : null) ?? row.birthday ?? null;
}
