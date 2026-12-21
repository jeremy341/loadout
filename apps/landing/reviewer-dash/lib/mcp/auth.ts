import type { AdminAccess } from "../roles";
import { bearerFrom, hashToken, looksLikeToken, tokenState, type McpTokenRow } from "./tokens";

// Ported from Pixl's lib/mcp/auth.ts. Authenticates one request to /api/mcp. No cookies are read, so there is no ambient credential
// for a browser to ride (the CSRF question simply does not arise); instead any request that carries an Origin header is refused, which
// is what a web page would send and what DNS-rebinding attacks rely on. MCP clients are not browsers and send none.
//
// A token only identifies a person. Their power is re-read from their role grants on every call, so removing a role cuts their tokens
// off immediately, and a token can never do more than its owner can in the dashboard.
//
// LOADOUT change: the token names a Person id, and accessFor resolves that person (./access.ts) where Pixl's resolves a Slack id.

export type McpAuthFailure =
  | "origin_not_allowed"
  | "token_in_query"
  | "missing_token"
  | "invalid_token"
  | "revoked_token"
  | "expired_token"
  | "no_role"
  | "rate_limited";

export type McpAuthResult =
  | { ok: true; access: AdminAccess; token: McpTokenRow }
  | { ok: false; status: 400 | 401 | 403 | 429; error: McpAuthFailure; personId?: string };

export interface McpAuthDeps {
  findToken(hash: string): Promise<McpTokenRow | null>;
  accessFor(personId: string): Promise<AdminAccess | null>;
  allow(tokenId: number): boolean;
  now(): number;
}

export async function authenticateMcp(request: Request, deps: McpAuthDeps): Promise<McpAuthResult> {
  if (request.headers.get("origin") !== null) {
    return { ok: false, status: 403, error: "origin_not_allowed" };
  }
  const url = new URL(request.url);
  if (url.searchParams.has("token") || url.searchParams.has("access_token")) {
    return { ok: false, status: 400, error: "token_in_query" };
  }
  const presented = bearerFrom(request.headers.get("authorization"));
  if (!presented) return { ok: false, status: 401, error: "missing_token" };
  // Shape check first, so garbage never reaches the database.
  if (!looksLikeToken(presented)) return { ok: false, status: 401, error: "invalid_token" };

  const token = await deps.findToken(hashToken(presented));
  if (!token) return { ok: false, status: 401, error: "invalid_token" };

  const now = deps.now();
  const state = tokenState(token, now);
  if (state === "revoked") return { ok: false, status: 401, error: "revoked_token", personId: token.person_id };
  if (state === "expired") return { ok: false, status: 401, error: "expired_token", personId: token.person_id };

  if (!deps.allow(token.id)) {
    return { ok: false, status: 429, error: "rate_limited", personId: token.person_id };
  }

  const access = await deps.accessFor(token.person_id);
  if (!access) return { ok: false, status: 403, error: "no_role", personId: token.person_id };
  return { ok: true, access, token };
}

// Per-token fixed window: 120 calls a minute. A model in a tool loop is fast
// but not that fast; this stops a runaway loop and a leaked token alike.
export function createTokenLimiter(limit = 120, windowMs = 60_000, now: () => number = Date.now) {
  const buckets = new Map<number, { window: number; count: number }>();
  return (tokenId: number): boolean => {
    const window = Math.floor(now() / windowMs);
    const b = buckets.get(tokenId);
    if (!b || b.window !== window) {
      if (buckets.size > 5000) buckets.clear();
      buckets.set(tokenId, { window, count: 1 });
      return true;
    }
    if (b.count >= limit) return false;
    b.count += 1;
    return true;
  };
}
