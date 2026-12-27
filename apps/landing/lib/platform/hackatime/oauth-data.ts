import { createHash, randomBytes } from "node:crypto";
import { decryptPIIWithRotation, encryptPII } from "@/lib/platform/pii-crypto";
import { recordAudit } from "../audit";
import { db } from "../db";
import { HackatimeApiError, isValidHackatimeUserId } from "./api";
import { addDays, dayKey, HISTORY_DAYS } from "./rules";
import {
  hackatimeLinkEnabled,
  hackatimeOAuthConfig,
  hackatimeRevokeUrl,
  HACKATIME_CONSENT_VERSION,
  refreshAccessToken,
  revokeToken,
  type OAuthTokens,
  type RevokeHint,
} from "./oauth";

const ATTEMPT_TTL_MS = 10 * 60_000;
const TOKEN_REFRESH_MARGIN_MS = 30_000;
// The transaction that holds the refresh lock also waits for it, and each refresh ahead of this one may take the token request's own
// 10 second limit. Being cut off after the provider has rotated the tokens would lose them, so this leaves room for a few in a row.
const REFRESH_TRANSACTION_TIMEOUT_MS = 60_000;
type Env = Record<string, string | undefined>;

export type StartAttemptResult =
  | { ok: true; state: string; nonce: string; codeVerifier: string | null; expiresAt: Date }
  | { ok: false; code: "consent-required" | "missing-person" | "banned" };

export type ConsumedAttempt = {
  id: string;
  personId: string;
  consentedAt: Date;
  consentVersion: string;
  pkceEnabled: boolean;
  expiresAt: Date;
};

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function randomValue(): string {
  return randomBytes(32).toString("base64url");
}

export async function startOAuthAttempt(
  personId: string,
  consentAccepted: boolean,
  pkceEnabled: boolean,
  now: Date = new Date(),
): Promise<StartAttemptResult> {
  if (!consentAccepted) return { ok: false, code: "consent-required" };
  const person = await db().person.findUnique({ where: { id: personId }, select: { bannedAt: true } });
  if (!person) return { ok: false, code: "missing-person" };
  if (person.bannedAt) return { ok: false, code: "banned" };

  const state = randomValue();
  const nonce = randomValue();
  const codeVerifier = pkceEnabled ? randomValue() : null;
  const expiresAt = new Date(now.getTime() + ATTEMPT_TTL_MS);
  await db().$transaction(async (tx) => {
    await tx.hackatimeOAuthAttempt.deleteMany({ where: { OR: [{ personId }, { expiresAt: { lt: now } }] } });
    await tx.hackatimeOAuthAttempt.create({
      data: {
        id: randomBytes(18).toString("base64url"),
        personId,
        stateHash: hash(state),
        nonceHash: hash(nonce),
        consentedAt: now,
        consentVersion: HACKATIME_CONSENT_VERSION,
        pkceEnabled,
        expiresAt,
      },
    });
  });
  return { ok: true, state, nonce, codeVerifier, expiresAt };
}

export async function consumeOAuthAttempt(
  state: string | null,
  nonce: string | null,
  personId: string,
  now: Date = new Date(),
): Promise<{ ok: true; attempt: ConsumedAttempt } | { ok: false; code: "invalid-state" | "consent-required" }> {
  if (!state || state.length > 200 || !nonce || nonce.length > 200) return { ok: false, code: "invalid-state" };
  const rows = await db().$queryRaw<ConsumedAttempt[]>`
    UPDATE "HackatimeOAuthAttempt"
    SET "consumedAt" = ${now}
    WHERE "stateHash" = ${hash(state)} AND "nonceHash" = ${hash(nonce)} AND "personId" = ${personId}
      AND "expiresAt" > ${now} AND "consumedAt" IS NULL
    RETURNING "id", "personId", "consentedAt", "consentVersion", "pkceEnabled", "expiresAt"`;
  const attempt = rows[0];
  if (!attempt) return { ok: false, code: "invalid-state" };
  if (attempt.consentVersion !== HACKATIME_CONSENT_VERSION || attempt.consentedAt.getTime() > now.getTime()) {
    await deleteOAuthAttempt(attempt.id);
    return { ok: false, code: "consent-required" };
  }
  return { ok: true, attempt };
}

export async function deleteOAuthAttempt(id: string): Promise<void> {
  await db().hackatimeOAuthAttempt.deleteMany({ where: { id } });
}

export async function completeOAuthLink(
  input: { attemptId: string; personId: string; hackatimeUserId: string; tokens: OAuthTokens; now?: Date },
  env?: Env,
): Promise<{ ok: true; relinked: boolean } | { ok: false; code: "invalid-state" | "missing-person" | "banned" | "invalid-id" | "in-use" | "other-account" }> {
  if (!isValidHackatimeUserId(input.hackatimeUserId)) return { ok: false, code: "invalid-id" };
  const now = input.now ?? new Date();
  const accessTokenEncrypted = encryptPII(input.tokens.accessToken, env);
  const refreshTokenEncrypted = input.tokens.refreshToken ? encryptPII(input.tokens.refreshToken, env) : null;
  return db().$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${input.personId} FOR UPDATE`;
    const person = await tx.person.findUnique({ where: { id: input.personId }, select: { bannedAt: true } });
    const attempt = await tx.hackatimeOAuthAttempt.findUnique({ where: { id: input.attemptId } });
    if (!person) {
      await tx.hackatimeOAuthAttempt.deleteMany({ where: { id: input.attemptId } });
      return { ok: false, code: "missing-person" } as const;
    }
    if (person.bannedAt) {
      await tx.hackatimeOAuthAttempt.deleteMany({ where: { id: input.attemptId } });
      return { ok: false, code: "banned" } as const;
    }
    if (
      !attempt || attempt.personId !== input.personId || !attempt.consumedAt || attempt.expiresAt <= now ||
      attempt.consentVersion !== HACKATIME_CONSENT_VERSION || attempt.consentedAt > now
    ) return { ok: false, code: "invalid-state" } as const;

    // hackatimeUserId has no unique index, so one Hackatime account could be linked to two people. The lock on the Hackatime id
    // makes two links of the same account wait for each other, and the second then sees the first.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`hackatime-user:${input.hackatimeUserId}`}))`;
    const holder = await tx.hackatimeLink.findFirst({
      where: { hackatimeUserId: input.hackatimeUserId, personId: { not: input.personId } },
      select: { personId: true },
    });
    if (holder) {
      await tx.hackatimeOAuthAttempt.deleteMany({ where: { id: input.attemptId } });
      return { ok: false, code: "in-use" } as const;
    }

    const existing = await tx.hackatimeLink.findUnique({ where: { personId: input.personId }, select: { hackatimeUserId: true } });
    const relinked = Boolean(existing && existing.hackatimeUserId !== input.hackatimeUserId);
    // Switching accounts would drop the Hackatime projects already chosen for LOADOUT projects, which is unlinking them.
    if (relinked && (await tx.hackatimeProject.count({ where: { personId: input.personId, projectId: { not: null } } })) > 0) {
      await tx.hackatimeOAuthAttempt.deleteMany({ where: { id: input.attemptId } });
      return { ok: false, code: "other-account" } as const;
    }
    if (relinked) {
      await tx.hoursDay.deleteMany({ where: { personId: input.personId } });
      await tx.hackatimeProject.deleteMany({ where: { personId: input.personId } });
    }
    const data = {
      hackatimeUserId: input.hackatimeUserId,
      accessTokenEncrypted,
      refreshTokenEncrypted,
      tokenExpiresAt: input.tokens.expiresAt,
      consentedAt: attempt.consentedAt,
      consentVersion: attempt.consentVersion,
      lastError: null,
      ...(relinked ? { linkedAt: now, lastSyncAt: null, lastStatus: null } : {}),
    };
    await tx.hackatimeLink.upsert({
      where: { personId: input.personId },
      create: { personId: input.personId, linkedAt: now, ...data },
      update: data,
    });
    await tx.hackatimeOAuthAttempt.delete({ where: { id: input.attemptId } });
    await recordAudit(tx, {
      actorId: input.personId,
      action: "hackatime.link",
      targetType: "person",
      targetId: input.personId,
      reason: relinked ? "Changed the linked Hackatime account" : "Linked a Hackatime account",
      after: { relinked },
    });
    return { ok: true, relinked } as const;
  });
}

export type HackatimePanelData =
  | { state: "disabled" | "not-configured"; hasStoredLink: boolean }
  | { state: "ready" }
  | { state: "linked"; projects: { name: string; hours: string; mappedProjectTitle: string | null }[]; lastError: string | null };

export async function hackatimePanelData(personId: string): Promise<HackatimePanelData> {
  const enabled = hackatimeLinkEnabled();
  const config = enabled ? hackatimeOAuthConfig() : null;
  if (!config) {
    const stored = await db().hackatimeLink.findUnique({ where: { personId }, select: { personId: true } });
    return { state: enabled ? "not-configured" : "disabled", hasStoredLink: Boolean(stored) };
  }
  const link = await db().hackatimeLink.findUnique({
    where: { personId },
    select: { accessTokenEncrypted: true, consentedAt: true, consentVersion: true, lastError: true },
  });
  if (
    !link?.accessTokenEncrypted || !link.consentedAt || link.consentVersion !== HACKATIME_CONSENT_VERSION
  ) return { state: "ready" };
  const rows = await db().hackatimeProject.findMany({
    where: { personId },
    select: { name: true, project: { select: { title: true } } },
    orderBy: { name: "asc" },
  });
  const from = addDays(dayKey(new Date()), -HISTORY_DAYS);
  const totals = await db().hoursDay.groupBy({
    by: ["hackatimeName"],
    where: { personId, day: { gte: new Date(`${from}T00:00:00.000Z`) } },
    _sum: { seconds: true },
  });
  const secondsByName = new Map(totals.map((row) => [row.hackatimeName, row._sum.seconds ?? 0]));
  return {
    state: "linked",
    projects: rows.map((row) => ({
      name: row.name,
      hours: ((secondsByName.get(row.name) ?? 0) / 3600).toFixed(1),
      mappedProjectTitle: row.project?.title ?? null,
    })),
    lastError: link.lastError,
  };
}

type SyncTokens = {
  accessTokenEncrypted: string | null;
  refreshTokenEncrypted: string | null;
  tokenExpiresAt: Date | null;
};

function tokenExpired(expiresAt: Date | null, now: Date): boolean {
  return expiresAt !== null && expiresAt.getTime() <= now.getTime() + TOKEN_REFRESH_MARGIN_MS;
}

// The access token for one sync. An expired token is refreshed under a per-person lock held until the new tokens are stored. Refresh
// tokens rotate, so two refreshes from the same stored token cannot both succeed: the second would be refused and recorded as a failed
// sync even though the first had just stored good tokens. A refresh that waited for the lock reads the stored tokens again and uses
// them when they came from the same account and are still valid.
export async function accessTokenForSync(
  input: SyncTokens & { personId: string; hackatimeUserId: string },
  now: Date,
): Promise<string | undefined> {
  if (!input.accessTokenEncrypted) return undefined;
  const access = decryptPIIWithRotation(input.accessTokenEncrypted);
  const refresh = decryptPIIWithRotation(input.refreshTokenEncrypted);
  if (!tokenExpired(input.tokenExpiresAt, now)) {
    await rewriteRotatedTokens(input, access.reencryptedValue, refresh.reencryptedValue);
    return access.value;
  }
  if (!refresh.value) throw new HackatimeApiError("unauthorized");
  const config = hackatimeOAuthConfig();
  if (!config) throw new HackatimeApiError("unauthorized");

  // The provider call runs inside the transaction, so the lock covers it.
  return db().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`hackatime-refresh:${input.personId}`}))`;
    const stored = await tx.hackatimeLink.findUnique({
      where: { personId: input.personId },
      select: { hackatimeUserId: true, accessTokenEncrypted: true, refreshTokenEncrypted: true, tokenExpiresAt: true },
    });
    const rotated = stored?.hackatimeUserId === input.hackatimeUserId && stored.refreshTokenEncrypted !== input.refreshTokenEncrypted;
    const source: SyncTokens = rotated && stored ? stored : input;
    if (rotated && !tokenExpired(source.tokenExpiresAt, now)) {
      const token = decryptPIIWithRotation(source.accessTokenEncrypted).value;
      if (token) return token;
    }
    const current = decryptPIIWithRotation(source.refreshTokenEncrypted).value;
    if (!current) throw new HackatimeApiError("unauthorized");

    const result = await refreshAccessToken(config, current, { now });
    if (!result.ok) throw new HackatimeApiError(result.code);
    const nextRefresh = result.value.refreshToken ?? current;
    // Written only over the tokens this refresh started from: a relink that lands mid-refresh has stored the new account's own.
    await tx.hackatimeLink.updateMany({
      where: {
        personId: input.personId,
        accessTokenEncrypted: source.accessTokenEncrypted,
        refreshTokenEncrypted: source.refreshTokenEncrypted,
      },
      data: {
        accessTokenEncrypted: encryptPII(result.value.accessToken),
        refreshTokenEncrypted: encryptPII(nextRefresh),
        tokenExpiresAt: result.value.expiresAt,
        lastError: null,
      },
    });
    return result.value.accessToken;
  }, { timeout: REFRESH_TRANSACTION_TIMEOUT_MS });
}

async function rewriteRotatedTokens(
  input: { personId: string; accessTokenEncrypted: string | null; refreshTokenEncrypted: string | null },
  access: string | null,
  refresh: string | null,
): Promise<void> {
  if (!access && !refresh) return;
  await db().hackatimeLink.updateMany({
    where: {
      personId: input.personId,
      accessTokenEncrypted: input.accessTokenEncrypted,
      refreshTokenEncrypted: input.refreshTokenEncrypted,
    },
    data: {
      ...(access ? { accessTokenEncrypted: access } : {}),
      ...(refresh ? { refreshTokenEncrypted: refresh } : {}),
    },
  });
}

export type StoredHackatimeTokens = { accessTokenEncrypted: string | null; refreshTokenEncrypted: string | null };
export type RevokeOutcome = "revoked" | "not-configured" | "no-token" | "failed";

// Revokes a stored grant upstream, for account erasure. Hackatime linking is not live yet: unless the link is configured and a
// revocation endpoint is set, nothing is sent. The refresh token goes first, since revoking it ends the grant at most providers.
// Never throws; the caller deletes the stored tokens whatever the outcome.
export async function revokeStoredHackatimeGrant(
  stored: StoredHackatimeTokens,
  deps: { env?: Record<string, string | undefined>; fetch?: typeof fetch } = {},
): Promise<RevokeOutcome> {
  const env = deps.env ?? process.env;
  const config = hackatimeOAuthConfig(env);
  const revokeUrl = hackatimeRevokeUrl(env);
  if (!config || !revokeUrl) return "not-configured";
  try {
    const tokens: [string, RevokeHint][] = [
      [decryptPIIWithRotation(stored.refreshTokenEncrypted, env).value, "refresh_token"],
      [decryptPIIWithRotation(stored.accessTokenEncrypted, env).value, "access_token"],
    ];
    const present = tokens.filter(([token]) => token);
    if (present.length === 0) return "no-token";
    let failed = false;
    for (const [token, hint] of present) {
      const result = await revokeToken(config, revokeUrl, token, hint, { fetch: deps.fetch });
      if (!result.ok) failed = true;
    }
    return failed ? "failed" : "revoked";
  } catch {
    return "failed";
  }
}
