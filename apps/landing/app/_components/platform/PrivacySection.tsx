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

function DeleteAccount({ handle, scheduledFor }: { handle: string; scheduledFor: string | null }) {
  const [open, setOpen] = useState(false);
  const [cancelling, start] = useTransition();
  const [message, setMessage] = useState("");
  const close = useCallback(() => setOpen(false), []);
  const typeId = useId();
  const action = useCallback(async (_prev: FormState, formData: FormData): Promise<FormState> => {
    const done = await requestDeletion(formData.get("typed"));
    return done.ok ? { status: "saved", message: "Deletion scheduled." } : { status: "error", message: done.message };
  }, []);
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
        <Callout tone="warning" title="Deletion scheduled">
          <p>Your account is scheduled to be deleted on {scheduledFor}.</p>
          <p className="sa-hint">Until then nothing is removed, but your API keys no longer work. You can still cancel.</p>
        </Callout>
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
        Deleting your account waits 7 days, so you can change your mind. After that it removes your projects, journal entries, hours, ledger, orders and API keys, and your profile. Records moderators need, such as the audit log, stay without your name on them. Deleted data cannot be brought back.
      </p>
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
            <p>This starts a 7 day wait. When it ends we remove your projects, journal, hours, orders and keys. Your API keys stop working now. You can cancel any time before the date.</p>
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

export function PrivacySection({ statsVisible, handle, scheduledFor }: Readonly<{ statsVisible: boolean; handle: string; scheduledFor: string | null }>) {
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
        <DeleteAccount handle={handle} scheduledFor={scheduledFor} />
      </Panel>
    </div>
  );
}
