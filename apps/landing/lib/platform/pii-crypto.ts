import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// AES-256-GCM with 32-byte keys from LOADOUT_PII_KEY and, during rotation, LOADOUT_PII_PREVIOUS_KEY.
// Stored values carry the versioned "enc:v1:" prefix, then base64 of iv (12 bytes) + auth tag (16 bytes) + ciphertext.
// New values always use the current key. Previous-key reads return replacement ciphertext so callers can migrate rows as they use them.
// Encryption fails closed without a current key; unprefixed legacy values still read unchanged.
const PREFIX = "enc:v1:";
const IV_BYTES = 12;
const TAG_BYTES = 16;

export function piiKey(env: Record<string, string | undefined> = process.env): Buffer {
  const raw = env.LOADOUT_PII_KEY?.trim() ?? "";
  if (!raw) throw new Error("LOADOUT_PII_KEY is not set");
  const key = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("LOADOUT_PII_KEY must decode to 32 bytes");
  return key;
}

export function encryptPII(value: string, env: Record<string, string | undefined> = process.env): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", piiKey(env), iv);
  const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

function keyFromValue(raw: string, name: string): Buffer {
  const key = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error(`${name} must decode to 32 bytes`);
  return key;
}

function decryptWithKey(value: string, key: Buffer): string {
  const packed = Buffer.from(value.slice(PREFIX.length), "base64");
  if (packed.length < IV_BYTES + TAG_BYTES) throw new Error("Encrypted PII value is malformed");
  const iv = packed.subarray(0, IV_BYTES);
  const tag = packed.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const body = packed.subarray(IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
}

export function decryptPIIWithRotation(
  value: string | null | undefined,
  env: Record<string, string | undefined> = process.env,
): { value: string; reencryptedValue: string | null } {
  if (!value) return { value: "", reencryptedValue: null };
  if (!value.startsWith(PREFIX)) return { value, reencryptedValue: null };
  const currentKey = piiKey(env);
  try {
    return { value: decryptWithKey(value, currentKey), reencryptedValue: null };
  } catch (currentError) {
    const previousRaw = env.LOADOUT_PII_PREVIOUS_KEY?.trim() ?? "";
    if (!previousRaw) throw currentError;
    const previousKey = keyFromValue(previousRaw, "LOADOUT_PII_PREVIOUS_KEY");
    const plaintext = decryptWithKey(value, previousKey);
    return { value: plaintext, reencryptedValue: encryptPII(plaintext, env) };
  }
}

export function decryptPII(value: string | null | undefined, env: Record<string, string | undefined> = process.env): string {
  return decryptPIIWithRotation(value, env).value;
}
