"use client";

import { useCallback, useId, useState, useTransition } from "react";
import { cancelDeletion, requestDeletion, setVisibility } from "@/app/(platform)/dashboard/(shell)/settings/actions";
import type { FormState } from "@/lib/platform/actions";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Field, Input, Switch } from "@/components/ui/Field";
import { InlineError } from "@/components/ui/InlineError";
import { Panel } from "@/components/ui/Panel";
import { ConfirmDialog } from "./ConfirmDialog";
import "./settings-api.css";

// Whether your handle and hours appear on public stats and leaderboards. It saves at once; if the save fails the switch goes back.
function Visibility({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const toggle = (next: boolean) => {
    setOn(next);
    setMessage("");
    setSaved(false);
    start(async () => {
      const done = await setVisibility(next).catch(() => ({ ok: false as const, message: "Something went wrong. Try again." }));
      if (!done.ok) {
        setOn(!next);
        setMessage(done.message);
      } else {
        setSaved(true);
      }
    });
  };
  return (
    <div className="sa-block">
      <Switch
        label="Show me on public stats and leaderboards"
        hint="When this is on, public stats and leaderboards show your handle and your hours, and nothing else. It is off until you turn it on."
        error={message}
        checked={on}
        disabled={pending}
        onChange={(event) => toggle(event.currentTarget.checked)}
      />
      <p className="sa-status" role="status">{saved && !message ? "Saved." : ""}</p>
    </div>
  );
}

// What erasure does is in lib/platform/privacy-erasure.ts: projects, journal, hours, Hackatime link, keys and profile details are
// removed; the Ore ledger and orders are kept for accounting with identifying fields cleared. The wait is the configured grace period
// (lib/platform/privacy.ts). The job that completes requests runs only when it is switched on, so until then a request is "requested",
// never "scheduled".
const NOT_RUNNING =
  "Automatic deletion is not switched on in this environment yet. A request is recorded and your API keys stop working, but nothing is removed until the LOADOUT team switches deletion on.";

function DeleteAccount({ handle, scheduledFor, graceDays, deletionRuns }: { handle: string; scheduledFor: string | null; graceDays: number; deletionRuns: boolean }) {
  const [open, setOpen] = useState(false);
  const [cancelling, start] = useTransition();
  const [message, setMessage] = useState("");
  const close = useCallback(() => setOpen(false), []);
  const typeId = useId();
  const action = useCallback(async (_prev: FormState, formData: FormData): Promise<FormState> => {
    const done = await requestDeletion(formData.get("typed"));
    if (!done.ok) return { status: "error", message: done.message };
    return { status: "saved", message: deletionRuns ? "Deletion scheduled." : "Deletion requested." };
  }, [deletionRuns]);
  const cancel = () => {
    setMessage("");
    start(async () => {
      const done = await cancelDeletion().catch(() => ({ ok: false as const, message: "Something went wrong. Try again." }));
      if (!done.ok) setMessage(done.message);
    });
  };

  if (scheduledFor) {
    return (
      <div className="sa-block">
        {deletionRuns ? (
          <Callout tone="warning" title="Deletion scheduled">
            <p>Your account is scheduled to be deleted on {scheduledFor}.</p>
            <p className="sa-hint">Until then nothing is removed, but your API keys no longer work. You can still cancel.</p>
          </Callout>
        ) : (
          <Callout tone="warning" title="Deletion requested">
            <p>Your deletion request is recorded. The earliest it can happen is {scheduledFor}.</p>
            <p className="sa-hint">{NOT_RUNNING} You can still cancel.</p>
          </Callout>
        )}
        <div className="sa-row">
          <Button onClick={cancel} loading={cancelling} loadingLabel="Cancelling">Cancel deletion</Button>
        </div>
        <InlineError>{message}</InlineError>
      </div>
    );
  }

  return (
    <div className="sa-block">
      <p className="sa-hint">
        Deleting your account waits {graceDays} days, so you can change your mind. After that it removes your projects, journal entries, hours, Hackatime link, API keys and profile details. Your Ore ledger and your orders are kept for accounting, with your name and details cleared from them. Records moderators need, such as the audit log, stay without your name on them. Deleted data cannot be brought back.
      </p>
      {deletionRuns ? null : <p className="sa-hint">{NOT_RUNNING}</p>}
      <div className="sa-row">
        <Button variant="danger" onClick={() => setOpen(true)}>Delete my account</Button>
      </div>
      <ConfirmDialog
        open={open}
        onClose={close}
        onDone={close}
        title="Delete your account?"
        body={
          <>
            <p>This starts a {graceDays} day wait. When it ends we remove your projects, journal, hours and keys; your ledger and orders are kept without your details. Your API keys stop working now. You can cancel any time before the date.</p>
            <Field label={`Type ${handle ? `“${handle}”` : "your email address"} to confirm`} id={typeId}>
              <Input name="typed" autoComplete="off" autoCapitalize="none" spellCheck={false} />
            </Field>
          </>
        }
        confirmLabel="Delete my account"
        action={action}
        fields={{}}
      />
    </div>
  );
}

export function PrivacySection({ statsVisible, handle, scheduledFor, graceDays, deletionRuns }: Readonly<{
  statsVisible: boolean;
  handle: string;
  scheduledFor: string | null;
  graceDays: number;
  deletionRuns: boolean;
}>) {
  return (
    <div className="sa-privacy-panels">
      <Panel title="Public stats" as="h3" className="sa-privacy-panel" bodyClassName="sa-privacy-panel-body">
        <Visibility initial={statsVisible} />
      </Panel>
      <Panel title="Your data" as="h3" className="sa-privacy-panel" bodyClassName="sa-privacy-panel-body">
        <p className="sa-hint">Everything LOADOUT holds about you, in one JSON file. You can download it twice a day.</p>
        <div className="sa-row">
          {/* A plain link, not a router link: the address answers with a file. */}
          <a className="ui-btn" data-variant="secondary" data-size="md" href="/dashboard/settings/export" download>Download my data</a>
        </div>
      </Panel>
      <Panel title="Delete my account" as="h3" tone="error" className="sa-privacy-panel sa-privacy-danger" bodyClassName="sa-privacy-panel-body">
        <DeleteAccount handle={handle} scheduledFor={scheduledFor} graceDays={graceDays} deletionRuns={deletionRuns} />
      </Panel>
    </div>
  );
}
