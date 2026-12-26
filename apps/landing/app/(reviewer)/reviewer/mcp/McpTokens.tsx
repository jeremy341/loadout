"use client";

// Ported from Pixl's app/mcp/McpTokens.tsx. LOADOUT changes: the import path, a "Connect an app" card with setup text for
// several MCP clients where Pixl shows one Claude Code command (reviewer-dash/lib/mcp/clients.ts), and the words about what a token can do
// (it reads what the role can open; owners can also propose and lift bans after a confirm step).

import { useState, useTransition } from "react";
import { createMcpToken, revokeMcpToken } from "./actions";
import Tabs from "@/reviewer-dash/app/_ui/Tabs";
import { TOKEN_PLACEHOLDER, mcpClientSetups } from "@/reviewer-dash/lib/mcp/clients";
import { Badge, Button, Callout, Card, CardHeader, Field, Input, Muted } from "@/reviewer-dash/app/_ui/ui";

export interface TokenView {
  id: number;
  label: string;
  prefix: string;
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
  state: "active" | "revoked" | "expired";
  owner: string;
}

const day = (iso: string) => iso.slice(0, 10);

function TokenRow({ t, showOwner, onRevoke, pending }: { t: TokenView; showOwner?: boolean; onRevoke: (id: number) => void; pending: boolean }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 first:border-t-0 first:pt-0">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <strong>{t.label}</strong>
          <code className="hc-mono">{t.prefix}…</code>
          <Badge tone={t.state === "active" ? "success" : "neutral"}>{t.state}</Badge>
        </div>
        <Muted>
          {showOwner ? `${t.owner} · ` : ""}created {day(t.createdAt)} · expires {day(t.expiresAt)} ·{" "}
          {t.lastUsedAt ? `last used ${day(t.lastUsedAt)}` : "never used"}
        </Muted>
      </div>
      {t.state === "active" && (
        <Button variant="danger" size="sm" disabled={pending} onClick={() => onRevoke(t.id)}>
          Revoke
        </Button>
      )}
    </li>
  );
}

export function McpTokens({
  mine,
  everyone,
  endpoint,
  activeLimit,
  maxDays,
  isOwner,
}: {
  mine: TokenView[];
  everyone: TokenView[];
  endpoint: string;
  activeLimit: number;
  maxDays: number;
  isOwner: boolean;
}) {
  const [label, setLabel] = useState("");
  const [days, setDays] = useState(30);
  const [error, setError] = useState<string | null>(null);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const active = mine.filter((t) => t.state === "active").length;

  const create = () =>
    start(async () => {
      setError(null);
      const res = await createMcpToken(label, days);
      if (res.ok) {
        setFresh(res.token);
        setLabel("");
      } else setError(res.error);
    });
  const revoke = (id: number) => {
    if (!window.confirm("Revoke this token? Anything using it stops working.")) return;
    start(async () => {
      setRevokeError(null);
      try {
        const res = await revokeMcpToken(id);
        if (!res.ok) setRevokeError("That token was not revoked. It may be revoked already. Reload the page and check.");
      } catch {
        setRevokeError("That token was not revoked. Try again.");
      }
    });
  };

  return (
    <>
      <Card>
        <CardHeader title="Create a token" />
        <div className="flex flex-col gap-4">
          <Muted>
            A token acts as you. It reads what your role can open, never shows builder personal details, and stops working the moment
            your role does. Owners can also propose and lift bans through it, each after a confirm step. You can hold {activeLimit} active
            tokens; yours expire after at most {maxDays} days.
          </Muted>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Name" hint="so you can tell tokens apart">
              <Input value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} placeholder="my laptop" />
            </Field>
            <Field label="Days">
              <Input type="number" min={1} max={maxDays} value={days} onChange={(e) => setDays(Number(e.target.value))} />
            </Field>
            <Button disabled={pending || !label.trim() || active >= activeLimit} onClick={create}>
              Create token
            </Button>
          </div>
          {error && <p role="alert">{error}</p>}
          {fresh && (
            <div className="flex flex-col gap-2" role="status">
              <strong>Copy it now. It will not be shown again.</strong>
              <code className="hc-mono break-all">{fresh}</code>
              <Muted>The setup steps below already include it.</Muted>
              <div>
                <Button variant="outline" size="sm" onClick={() => setFresh(null)}>
                  I have copied it
                </Button>
              </div>
            </div>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title="Connect an app" />
        <div className="flex flex-col gap-4">
          <Muted>
            {fresh
              ? "Pick your app. The text includes your new token, so keep it to yourself."
              : `Pick your app. Create a token first, then put it where the text says ${TOKEN_PLACEHOLDER}.`}
          </Muted>
          <Tabs
            tabs={mcpClientSetups(endpoint, fresh).map((client) => ({
              key: client.key,
              label: client.label,
              content: (
                <div className="flex flex-col gap-2 pt-3">
                  <span>{client.how}</span>
                  <pre className="hc-mono whitespace-pre-wrap [overflow-wrap:anywhere]">{client.text}</pre>
                  {client.note && <Muted>{client.note}</Muted>}
                </div>
              ),
            }))}
          />
        </div>
      </Card>

      {revokeError && (
        <Callout tone="danger" icon="important">
          {revokeError}
        </Callout>
      )}

      <Card>
        <CardHeader title="Your tokens" count={mine.length} />
        {mine.length === 0 ? (
          <Muted>None yet.</Muted>
        ) : (
          <ul className="flex flex-col gap-3">
            {mine.map((t) => (
              <TokenRow key={t.id} t={t} onRevoke={revoke} pending={pending} />
            ))}
          </ul>
        )}
      </Card>

      {isOwner && (
        <Card>
          <CardHeader title="Everyone else's active tokens" count={everyone.length} />
          {everyone.length === 0 ? (
            <Muted>None.</Muted>
          ) : (
            <ul className="flex flex-col gap-3">
              {everyone.map((t) => (
                <TokenRow key={t.id} t={t} showOwner onRevoke={revoke} pending={pending} />
              ))}
            </ul>
          )}
        </Card>
      )}
    </>
  );
}
