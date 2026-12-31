"use client";

import { useCallback, useId, useState } from "react";
import { createKey, revokeKey, type KeyResult } from "@/app/(platform)/dashboard/(shell)/settings/actions";
import type { FormState } from "@/lib/platform/actions";
import { keyErrorField, type KeyErrorField } from "@/lib/platform/api-key-form";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Checkbox, Field, Input } from "@/components/ui/Field";
import { EmptyState } from "@/components/ui/EmptyState";
import { InlineError } from "@/components/ui/InlineError";
import { SegmentedControl } from "@/components/ui/Tabs";
import { ConfirmDialog } from "./ConfirmDialog";
import { SectionLine } from "./SectionLine";
import "./settings-api.css";

export type KeyRowView = {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  created: string;
  lastUsed: string;
  expires: string;
  state: "active" | "revoked" | "expired";
};

export type ScopeInfo = { scope: string; label: string; meaning: string };

const EXPIRY: { key: string; label: string }[] = [
  { key: "never", label: "Never" },
  { key: "30", label: "30 days" },
  { key: "90", label: "90 days" },
  { key: "365", label: "1 year" },
];

function RevokeLink({ row }: { row: KeyRowView }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const action = useCallback(async (_prev: FormState, formData: FormData): Promise<FormState> => {
    const done = await revokeKey(formData.get("id"));
    return done.ok ? { status: "saved", message: "Key revoked." } : { status: "error", message: done.message };
  }, []);
  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)} aria-label={`Revoke the key ${row.name}`}>
        Revoke
      </Button>
      <ConfirmDialog
        open={open}
        onClose={close}
        onDone={close}
        title="Revoke this key?"
        body={
          <p>
            <strong>{row.name}</strong> ({row.prefix}…) stops working straight away. Anything that uses it will get a 401 error. This cannot be undone, but you can make a new key.
          </p>
        }
        confirmLabel="Revoke key"
        action={action}
        fields={{ id: row.id }}
      />
    </>
  );
}

// The new key, shown once. It is selected on focus so it can be copied by hand if the clipboard is blocked.
function Reveal({ plaintext, onDone }: { plaintext: string; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(plaintext);
      setCopied(true);
    } catch {
      const field = document.getElementById("sa-reveal-key") as HTMLInputElement | null;
      field?.select();
      setCopied(false);
    }
  };
  return (
    <div className="sa-reveal" role="group" aria-label="Your new key">
      <input id="sa-reveal-key" className="sa-reveal-key" readOnly value={plaintext} onFocus={(event) => event.currentTarget.select()} aria-label="Your new API key" spellCheck={false} autoComplete="off" />
      <p className="sa-reveal-note">This is the only time the key is shown.</p>
      <div className="sa-row">
        <Button onClick={copy}>Copy</Button>
        <span className="sa-status" role="status">{copied ? "Copied" : ""}</span>
        <Button variant="primary" onClick={onDone}>I have saved it</Button>
      </div>
    </div>
  );
}

function CreateForm({ scopes, full, onCreated }: { scopes: ScopeInfo[]; full: boolean; onCreated: (plaintext: string) => void }) {
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [expiry, setExpiry] = useState("never");
  const [error, setError] = useState<{ field: KeyErrorField; message: string } | null>(null);
  const [pending, setPending] = useState(false);
  const scopesErrorId = useId();
  const expiryErrorId = useId();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    let result: KeyResult;
    try {
      result = await createKey({ name, scopes: picked, expiry });
    } catch {
      result = { ok: false, message: "Something went wrong. Try again." };
    }
    setPending(false);
    if (result.ok) {
      setName("");
      setPicked([]);
      setExpiry("never");
      onCreated(result.plaintext);
    } else {
      setError({ field: keyErrorField(result.message), message: result.message });
    }
  };

  const at = (field: KeyErrorField) => (error?.field === field ? error.message : undefined);

  return (
    <form className="sa-form pf-plate" onSubmit={submit} noValidate>
      <Field label="Name" hint="For example Laptop script." error={at("name")}>
        <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={60} autoComplete="off" />
      </Field>
      <fieldset className="sa-fieldset" aria-describedby={at("scopes") ? scopesErrorId : undefined}>
        <legend>What it can read</legend>
        <div className="sa-scopes">
          {scopes.map((s) => (
            <Checkbox
              key={s.scope}
              checked={picked.includes(s.scope)}
              onChange={(event) => setPicked((now) => (event.target.checked ? [...now, s.scope] : now.filter((x) => x !== s.scope)))}
              label={<strong>{s.label}</strong>}
              hint={s.meaning}
            />
          ))}
        </div>
        <InlineError id={scopesErrorId}>{at("scopes")}</InlineError>
      </fieldset>
      <div className="sa-expiry">
        <p className="ui-field-label">Expires</p>
        <SegmentedControl className="ui-choice" label="Expires" items={EXPIRY} value={expiry} onChange={setExpiry} />
        <InlineError id={expiryErrorId}>{at("expiry")}</InlineError>
      </div>
      <InlineError>{at("form")}</InlineError>
      <div className="sa-row">
        <Button type="submit" variant="primary" loading={pending} loadingLabel="Creating" disabled={full}>
          Create key
        </Button>
        {full ? <span className="sa-status">You have five active keys. Revoke one to make another.</span> : null}
      </div>
    </form>
  );
}

// The API tab: the keys you have, then (beside them on a wide page) the form that makes one.
export function ApiKeysSection({ keys, scopes, activeCount, max }: Readonly<{ keys: KeyRowView[]; scopes: ScopeInfo[]; activeCount: number; max: number }>) {
  const [revealed, setRevealed] = useState<string | null>(null);
  const label = useCallback((scope: string) => scopes.find((s) => s.scope === scope)?.label ?? scope, [scopes]);
  return (
    <div className="sa-api">
      <section aria-labelledby="keys-heading">
        <SectionLine id="keys-heading" title="API keys" count={<>{activeCount} of {max} active</>} />
        {revealed ? (
          <Callout tone="warning" title="Your new key">
            <Reveal plaintext={revealed} onDone={() => setRevealed(null)} />
          </Callout>
        ) : null}

        {keys.length === 0 ? (
          <EmptyState>You have no keys yet.</EmptyState>
        ) : (
          <ul className="sa-keys pf-plate" aria-label="Your API keys">
            {keys.map((k) => (
              <li key={k.id} className="sa-key" data-state={k.state}>
                <div className="sa-key-head">
                  <span className="sa-key-name">{k.name}</span>
                  <code className="sa-key-prefix">{k.prefix}…</code>
                  {k.state !== "active" ? <span className="sa-key-tag">{k.state === "revoked" ? "Revoked" : "Expired"}</span> : null}
                  {k.state === "active" ? <RevokeLink row={k} /> : null}
                </div>
                <p className="sa-key-scopes">{k.scopes.map(label).join(", ")}</p>
                <dl className="sa-key-dates">
                  <div><dt>Created</dt><dd>{k.created}</dd></div>
                  <div><dt>Last used</dt><dd>{k.lastUsed}</dd></div>
                  <div><dt>Expires</dt><dd>{k.expires}</dd></div>
                </dl>
              </li>
            ))}
          </ul>
        )}

        <div className="sa-limits">
          <p>Keys can only read. They can never change anything.</p>
          <p>
            Up to {max} active keys. Each key gets 60 requests a minute and 5,000 a day. <a href="/api/v1/docs">Read the API docs</a>.
          </p>
        </div>
      </section>

      <section aria-labelledby="sa-create-heading">
        <SectionLine id="sa-create-heading" title="Create a key" />
        <CreateForm scopes={scopes} full={activeCount >= max} onCreated={setRevealed} />
      </section>
    </div>
  );
}
