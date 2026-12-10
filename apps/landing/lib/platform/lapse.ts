import type { Checked } from "./journal";
import { MAX_LAPSE_URL_LENGTH } from "./lapse-constants";

export { MAX_LAPSE_URL_LENGTH } from "./lapse-constants";

const HOST_LABEL = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

function normalizedHost(raw: string): string {
  return raw.trim().toLowerCase().replace(/\.$/, "");
}

function isHostName(host: string): boolean {
  const labels = host.split(".");
  return /[a-z]/.test(host) && host.length <= 253 && labels.length > 1 && labels.every((label) => label.length <= 63 && HOST_LABEL.test(label));
}

export function parseLapseHosts(raw: string | undefined): string[] {
  if (!raw?.trim()) return [];
  const hosts = raw.split(",").map(normalizedHost).filter(Boolean);
  if (hosts.some((host) => !isHostName(host))) {
    throw new Error("LOADOUT_LAPSE_HOSTS must contain comma-separated host names only.");
  }
  return [...new Set(hosts)];
}

export const LAPSE_HOSTS: readonly string[] = Object.freeze(parseLapseHosts(process.env.LOADOUT_LAPSE_HOSTS));

export type LapseUrlCheck =
  | { ok: true; value: string; verified: boolean }
  | { ok: false; message: string };

const invalid = (message: string): LapseUrlCheck => ({ ok: false, message });

export function validateLapseUrl(raw: unknown, hosts: readonly string[] = LAPSE_HOSTS): LapseUrlCheck {
  if (typeof raw !== "string") return invalid("Paste a valid Lapse recording URL.");
  if (raw.length > MAX_LAPSE_URL_LENGTH) return invalid(`Keep the Lapse URL under ${MAX_LAPSE_URL_LENGTH} characters.`);
  const text = raw.trim();
  if (!text) return invalid("Paste a Lapse recording URL.");

  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return invalid("Paste a valid Lapse recording URL.");
  }
  if (url.protocol !== "https:") return invalid("Use an HTTPS recording URL.");
  const authority = text.match(/^https:\/\/([^/?#]*)/i)?.[1] ?? "";
  if (url.username || url.password || authority.includes("@")) return invalid("Recording URLs cannot include a username or password.");

  const host = normalizedHost(url.hostname);
  if (hosts.length > 0 && !hosts.includes(host)) return invalid("Use a URL from a configured Lapse host.");
  return { ok: true, value: url.toString(), verified: hosts.length > 0 };
}

export function checkLapseUrl(raw: unknown): Checked<string | null> {
  if (raw === null || raw === undefined || (typeof raw === "string" && raw.trim() === "")) return { ok: true, value: null };
  const checked = validateLapseUrl(raw);
  return checked.ok ? { ok: true, value: checked.value } : { ok: false, message: checked.message };
}
