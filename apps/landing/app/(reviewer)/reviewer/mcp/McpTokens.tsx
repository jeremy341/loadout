"use client";

// Ported from Pixl's app/mcp/McpTokens.tsx. LOADOUT changes: the import path, a "Connect your agent" card (SetupGuide.tsx) where Pixl
// shows one Claude Code command, and the words about what a token can do.

import { useState, useTransition } from "react";
import { createMcpToken, revokeMcpToken } from "./actions";
import { Badge, Button, Callout, Card, CardHeader, Details, Field, Input, Muted } from "@/reviewer-dash/app/_ui/ui";
import { CopyBlock, SetupGuide } from "./SetupGuide";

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
  children,
}: {
  mine: TokenView[];
  everyone: TokenView[];
  endpoint: string;
  activeLimit: number;
  maxDays: number;
  isOwner: boolean;
  children?: React.ReactNode;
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
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,36rem)_minmax(0,1fr)]">
      <Card>
        <CardHeader title="1. Create a token" />
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Name" className="w-56 max-w-full">
              <Input value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} placeholder="my laptop" />
            </Field>
            <Field label="Days" className="w-20">
              <Input type="number" min={1} max={maxDays} value={days} onChange={(e) => setDays(Number(e.target.value))} />
            </Field>
            <Button disabled={pending || !label.trim() || active >= activeLimit} onClick={create}>
              Create token
            </Button>
          </div>
          {active >= activeLimit && <Muted>You hold {activeLimit} active tokens. Revoke one to make another.</Muted>}
          {error && <p role="alert">{error}</p>}
          {fresh && (
            <div className="flex flex-col gap-2">
              <strong role="status">Copy it now. It will not be shown again.</strong>
              <CopyBlock name="token" text={fresh} />
              <div>
                <Button variant="outline" size="sm" onClick={() => setFresh(null)}>
                  I have copied it
                </Button>
              </div>
            </div>
          )}
          <Details summary="What a token can do">
            <Muted>
              A token acts as you. It reads what your role can open and stops working the moment your role does. It shows no builder
              personal details, except that an owner can look up one builder&apos;s Slack id at a time, which is recorded. Moderators and
              owners can also propose bans through it. Owners can also lift bans, give or take back Ore and message a builder. Every
              change is previewed first and applied only when confirmed. You can hold {activeLimit} active tokens; yours expire after at
              most {maxDays} days.
            </Muted>
          </Details>
        </div>
        <div className="mt-5">
          <SetupGuide endpoint={endpoint} token={fresh} />
        </div>
      </Card>

      <div className="flex min-w-0 flex-col gap-4">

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
        <Details summary={`Everyone else's active tokens (${everyone.length})`}>
          {everyone.length === 0 ? (
            <Muted>None.</Muted>
          ) : (
            <ul className="flex flex-col gap-3">
              {everyone.map((t) => (
                <TokenRow key={t.id} t={t} showOwner onRevoke={revoke} pending={pending} />
              ))}
            </ul>
          )}
        </Details>
      )}
      {children}
      </div>
    </div>
  );
}
