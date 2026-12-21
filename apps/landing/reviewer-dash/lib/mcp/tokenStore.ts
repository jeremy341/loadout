import { db } from "@/lib/platform/db";
import {
  MAX_ACTIVE_TOKENS,
  clampTtlDays,
  cleanLabel,
  generateToken,
  hashToken,
  tokenPrefix,
  type McpTokenRow,
} from "./tokens";

// Ported from Pixl's lib/mcp/tokenStore.ts. The database side of the staff MCP tokens (the McpToken table, migration
// 20261221120000_reviewer_mcp_tokens). Only the SHA-256 of a token is ever stored or compared; the plaintext exists once, in the
// return value of createToken.
//
// LOADOUT changes: Prisma where Pixl uses SQL, a Person id where Pixl uses a Slack id, and a serializable transaction where Pixl takes
// an advisory lock to keep two simultaneous creates from passing the five-token cap together.

const SELECT = {
  id: true,
  personId: true,
  label: true,
  prefix: true,
  createdAt: true,
  expiresAt: true,
  lastUsedAt: true,
  revokedAt: true,
} as const;

type Selected = {
  id: number;
  personId: string;
  label: string;
  prefix: string;
  createdAt: Date;
  expiresAt: Date;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
};

function asRow(r: Selected): McpTokenRow {
  return {
    id: r.id,
    person_id: r.personId,
    label: r.label,
    prefix: r.prefix,
    created_at: r.createdAt.toISOString(),
    expires_at: r.expiresAt.toISOString(),
    last_used_at: r.lastUsedAt ? r.lastUsedAt.toISOString() : null,
    revoked_at: r.revokedAt ? r.revokedAt.toISOString() : null,
  };
}

export class TokenLimitError extends Error {}

export async function createToken(
  personId: string,
  labelRaw: unknown,
  ttlDaysRaw: unknown,
): Promise<{ token: string; row: McpTokenRow }> {
  const label = cleanLabel(labelRaw);
  if (!label) throw new TokenLimitError("Give the token a name so you can recognise it later.");
  const token = generateToken();
  const days = clampTtlDays(ttlDaysRaw);
  const now = new Date();
  const row = await db().$transaction(
    async (tx) => {
      const active = await tx.mcpToken.count({ where: { personId, revokedAt: null, expiresAt: { gt: now } } });
      if (active >= MAX_ACTIVE_TOKENS) {
        throw new TokenLimitError(`You already have ${MAX_ACTIVE_TOKENS} active tokens. Revoke one first.`);
      }
      return tx.mcpToken.create({
        data: {
          personId,
          label,
          tokenHash: hashToken(token),
          prefix: tokenPrefix(token),
          expiresAt: new Date(now.getTime() + days * 86_400_000),
        },
        select: SELECT,
      });
    },
    { isolationLevel: "Serializable" },
  );
  return { token, row: asRow(row) };
}

export async function listTokensFor(personId: string): Promise<McpTokenRow[]> {
  const rows = await db().mcpToken.findMany({ where: { personId }, orderBy: { createdAt: "desc" }, take: 50, select: SELECT });
  return rows.map(asRow);
}

// Owners see every active token so they can cut one off; hashes never leave the database.
export async function listActiveTokens(): Promise<McpTokenRow[]> {
  const rows = await db().mcpToken.findMany({
    where: { revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: SELECT,
  });
  return rows.map(asRow);
}

export async function findTokenByHash(hash: string): Promise<McpTokenRow | null> {
  const row = await db().mcpToken.findUnique({ where: { tokenHash: hash }, select: SELECT });
  return row ? asRow(row) : null;
}

// Revokes one token. A non-owner can only revoke their own. Returns whether a live token was actually revoked.
export async function revokeToken(id: number, byPersonId: string, isOwner: boolean): Promise<boolean> {
  const { count } = await db().mcpToken.updateMany({
    where: { id, revokedAt: null, ...(isOwner ? {} : { personId: byPersonId }) },
    data: { revokedAt: new Date(), revokedById: byPersonId },
  });
  return count > 0;
}

// last_used_at is for the person's own "is this still in use" check, not for
// security, so a failed write must never fail the call.
export async function touchToken(id: number): Promise<void> {
  try {
    await db().mcpToken.updateMany({
      where: { id, OR: [{ lastUsedAt: null }, { lastUsedAt: { lt: new Date(Date.now() - 60_000) } }] },
      data: { lastUsedAt: new Date() },
    });
  } catch (e) {
    console.error("[mcp] touchToken failed", (e as Error).message);
  }
}
