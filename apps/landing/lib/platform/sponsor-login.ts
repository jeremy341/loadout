import { createHash, timingSafeEqual } from "node:crypto";

// Sponsor login: one shared password opens a private guest account for each sponsor. A guest is a real Person with the "sponsor" role,
// so it reads the platform like any participant and may write in the places listed in session.ts (requireSandboxViewer); what it
// writes is deleted with the account, 20 minutes after it was made (sponsor-account.ts). The password comes only from
// LOADOUT_SPONSOR_PASSWORD; there is no default and nothing is stored in the database.
export const SPONSOR_ROLE = "sponsor";
// How long a guest account, its session and everything it wrote live.
export const SPONSOR_TTL_MS = 20 * 60 * 1000;
// The .invalid top-level domain can never receive mail or belong to a real person.
export const SPONSOR_EMAIL_DOMAIN = "guest.loadout.invalid";
export const SPONSOR_NAME = "Sponsor guest";
// A shorter password is refused outright: the login stays off until a real one is set.
export const SPONSOR_MIN_PASSWORD_LENGTH = 12;

type Env = Record<string, string | undefined>;

function configured(env: Env): string {
  return env.LOADOUT_SPONSOR_PASSWORD?.trim() ?? "";
}

export function sponsorLoginEnabled(env: Env = process.env): boolean {
  return configured(env).length >= SPONSOR_MIN_PASSWORD_LENGTH;
}

// Compares hashes of equal length, so the time taken does not depend on how much of the password matched.
function isFilledString(raw: unknown): raw is string {
  return typeof raw === "string" && raw.length > 0;
}

export function checkSponsorPassword(raw: unknown, env: Env = process.env): boolean {
  if (!sponsorLoginEnabled(env)) return false;
  if (!isFilledString(raw)) return false;
  const given = createHash("sha256").update(raw.trim()).digest();
  const wanted = createHash("sha256").update(configured(env)).digest();
  return timingSafeEqual(given, wanted);
}

export function isSponsorViewer(viewer: { roles?: readonly string[] }): boolean {
  return viewer.roles?.includes(SPONSOR_ROLE) ?? false;
}

// Spread into a Person filter (a query on people, or an owner or author relation): what a guest writes is seen by that guest only.
// The rest of the platform stays open to a guest as to anyone.
export function noOtherGuests(viewerId: string) {
  return { AND: [{ OR: [{ id: viewerId }, { roles: { none: { role: SPONSOR_ROLE } } }] }] };
}

export function sponsorGuestEmail(id: string): string {
  return `sponsor-${id}@${SPONSOR_EMAIL_DOMAIN}`;
}

export function isSponsorGuestEmail(email: string): boolean {
  return email.toLowerCase().endsWith(`@${SPONSOR_EMAIL_DOMAIN}`);
}

// The moment a guest created at `createdAt` is due to go.
export function sponsorExpiry(createdAt: Date): Date {
  return new Date(createdAt.getTime() + SPONSOR_TTL_MS);
}
