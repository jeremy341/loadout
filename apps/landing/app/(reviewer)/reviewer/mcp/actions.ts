"use server";

import { revalidatePath } from "next/cache";
import { guardedAction } from "@/reviewer-dash/lib/guard";
import { TokenLimitError, createToken, revokeToken } from "@/reviewer-dash/lib/mcp/tokenStore";

// Ported from Pixl's app/mcp/actions.ts. Staff MCP tokens. Anyone with a role may mint a token for themselves; it can never do more
// than they can in the dashboard (reviewer-dash/lib/mcp/auth.ts re-reads their roles on every call). The plaintext token is returned
// exactly once, to the browser that asked; only its hash is stored and the audit row records no token text.
// LOADOUT change: tokens belong to the Person id (Pixl: the Slack id).

export const createMcpToken = guardedAction(
  "mcp.token_create",
  "staff",
  async (access, label: string, ttlDays: number): Promise<{ ok: true; token: string } | { ok: false; error: string }> => {
    try {
      const { token } = await createToken(access.session.personId, label, ttlDays);
      revalidatePath("/mcp");
      return { ok: true, token };
    } catch (e) {
      if (e instanceof TokenLimitError) return { ok: false, error: e.message };
      console.error("[mcp] token create failed", e instanceof Error ? e.message : e);
      return { ok: false, error: "Could not create the token. Try again; if it keeps failing, ask an owner to check the server logs." };
    }
  },
);

export const revokeMcpToken = guardedAction(
  "mcp.token_revoke",
  "staff",
  async (access, id: number): Promise<{ ok: boolean }> => {
    if (!Number.isInteger(id) || id <= 0) return { ok: false };
    // Owners may revoke anyone's token; everyone else only their own.
    const ok = await revokeToken(id, access.session.personId, access.isOwner);
    revalidatePath("/mcp");
    return { ok };
  },
);
