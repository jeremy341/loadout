// The public journal link: /journals/[projectId]/[token], one project's journal entries for someone with no account (an auditor).
// Pure rules only: the token, the address shape and the comparison. The reads and writes are in journal-share-data.ts.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

// 32 random bytes as base64url is always 43 characters.
const TOKEN = "[A-Za-z0-9_-]{43}";
const ID = "[A-Za-z0-9_-]{1,64}";
const PAGE_PATH = new RegExp(`^/journals/${ID}/${TOKEN}$`);
const TOKEN_ONLY = new RegExp(`^${TOKEN}$`);
const ID_ONLY = new RegExp(`^${ID}$`);

export const newShareToken = (): string => randomBytes(32).toString("base64url");

export const isShareAddress = (projectId: string, token: string): boolean => ID_ONLY.test(projectId) && TOKEN_ONLY.test(token);

// The one page shape that needs neither a session nor the shared-password gate (proxy.ts).
export const isSharedJournalPath = (pathname: string): boolean => PAGE_PATH.test(pathname);

export const sharedJournalPath = (projectId: string, token: string): string => `/journals/${projectId}/${token}`;
export const sharedPhotoPath = (projectId: string, token: string, mediaId: string): string =>
  `/api/journals/${projectId}/${token}/media/${mediaId}`;

// Constant time whatever the input: both sides are hashed, so their lengths never differ. No stored token matches nothing.
export function tokenMatches(stored: string | null | undefined, given: string): boolean {
  const digest = (value: string): Buffer => createHash("sha256").update(value).digest();
  const same = timingSafeEqual(digest(stored ?? ""), digest(given));
  return same && !!stored;
}
