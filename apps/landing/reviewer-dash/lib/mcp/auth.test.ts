import { describe, expect, test } from "bun:test";
import { authenticateMcp, createTokenLimiter, type McpAuthDeps } from "./auth";
import { generateToken, hashToken, type McpTokenRow } from "./tokens";
import { testAccess } from "./testAccess";
import type { AdminAccess } from "../roles";

// Ported from Pixl's lib/mcp/auth.test.ts.
const NOW = Date.parse("2026-12-10T12:00:00Z");
const token = generateToken();

function row(over: Partial<McpTokenRow> = {}): McpTokenRow {
  return {
    id: 1,
    person_id: "p-reviewer",
    label: "laptop",
    prefix: token.slice(0, 8),
    created_at: "2026-12-01T00:00:00Z",
    expires_at: "2027-01-01T00:00:00Z",
    last_used_at: null,
    revoked_at: null,
    ...over,
  };
}

const reviewer = (): AdminAccess => testAccess("p-reviewer", ["reviewer"]);

function deps(over: Partial<McpAuthDeps> = {}, stored: McpTokenRow | null = row()): McpAuthDeps {
  return {
    findToken: async (hash) => (stored && hash === hashToken(token) ? stored : null),
    accessFor: async () => reviewer(),
    allow: () => true,
    now: () => NOW,
    ...over,
  };
}

const req = (headers: Record<string, string> = { authorization: `Bearer ${token}` }, url = "https://review.example/api/mcp") =>
  new Request(url, { method: "POST", headers });

describe("authenticateMcp", () => {
  test("a valid token resolves the owner's current access", async () => {
    let asked = "";
    const res = await authenticateMcp(req(), deps({ accessFor: async (id) => ((asked = id), reviewer()) }));
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.access.isReviewer).toBe(true);
    expect(asked).toBe("p-reviewer");
  });

  test("no header, wrong scheme or malformed token is 401", async () => {
    const shapes: Record<string, string>[] = [{}, { authorization: "Basic abc" }, { authorization: "Bearer nope" }, { authorization: `Bearer pxm_${"a".repeat(43)}` }];
    for (const headers of shapes) {
      const res = await authenticateMcp(req(headers), deps());
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.status).toBe(401);
    }
  });

  test("an unknown but well-formed token is 401", async () => {
    const res = await authenticateMcp(req({ authorization: `Bearer ${generateToken()}` }), deps());
    expect(res).toMatchObject({ ok: false, status: 401, error: "invalid_token" });
  });

  test("revoked and expired tokens are refused and name the person for the audit log", async () => {
    const revoked = await authenticateMcp(req(), deps({}, row({ revoked_at: "2026-12-02T00:00:00Z" })));
    expect(revoked).toMatchObject({ ok: false, status: 401, error: "revoked_token", personId: "p-reviewer" });
    const expired = await authenticateMcp(req(), deps({}, row({ expires_at: "2026-12-05T00:00:00Z" })));
    expect(expired).toMatchObject({ ok: false, status: 401, error: "expired_token" });
  });

  test("a token whose owner lost every role is 403, immediately", async () => {
    const res = await authenticateMcp(req(), deps({ accessFor: async () => null }));
    expect(res).toMatchObject({ ok: false, status: 403, error: "no_role" });
  });

  test("any Origin header is refused (browsers send it, MCP clients do not)", async () => {
    const res = await authenticateMcp(req({ authorization: `Bearer ${token}`, origin: "https://evil.example" }), deps());
    expect(res).toMatchObject({ ok: false, status: 403, error: "origin_not_allowed" });
  });

  test("a token in the query string is refused", async () => {
    const res = await authenticateMcp(req({}, `https://review.example/api/mcp?token=${token}`), deps());
    expect(res).toMatchObject({ ok: false, status: 400, error: "token_in_query" });
    const res2 = await authenticateMcp(req({}, `https://review.example/api/mcp?access_token=${token}`), deps());
    expect(res2).toMatchObject({ ok: false, status: 400 });
  });

  test("a rate-limited token is 429 before the role lookup", async () => {
    let looked = false;
    const res = await authenticateMcp(
      req(),
      deps({
        allow: () => false,
        accessFor: async () => {
          looked = true;
          return reviewer();
        },
      }),
    );
    expect(res).toMatchObject({ ok: false, status: 429 });
    expect(looked).toBe(false);
  });

  test("a stored hash is never the token", () => {
    expect(hashToken(token)).not.toContain(token.slice(4));
  });
});

describe("createTokenLimiter", () => {
  test("allows up to the limit per window per token, then resets", () => {
    let t = 0;
    const allow = createTokenLimiter(2, 1000, () => t);
    expect(allow(1)).toBe(true);
    expect(allow(1)).toBe(true);
    expect(allow(1)).toBe(false);
    expect(allow(2)).toBe(true);
    t = 1000;
    expect(allow(1)).toBe(true);
  });
});
