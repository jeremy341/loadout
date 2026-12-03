"use client";

import { useActionState, useEffect, useId, useState } from "react";
import type { FormState } from "@/lib/platform/actions";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogActions, DialogBody } from "@/components/ui/Dialog";
import { InlineError } from "@/components/ui/InlineError";
import "./toolbelt.css";

const idle: FormState = { status: "idle" };

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

type Props = {
  open: boolean;
  // Native Escape, Cancel and a finished action all end here. The caller then decides where focus goes.
  onClose: () => void;
  onDone: () => void;
  title: string;
  // Body text. A fragment is fine; it is what aria-describedby points at.
  body: React.ReactNode;
  confirmLabel: string;
  action: Action;
  fields: Record<string, string>;
};

function ConfirmForm({ body, confirmLabel, action, fields, onClose, onDone, bodyId, onBusy }: Omit<Props, "open" | "title"> & { bodyId: string; onBusy: (busy: boolean) => void }) {
  const [state, run, pending] = useActionState(action, idle);
  // The modal around this form blocks Escape, the backdrop and Close while the action runs.
  useEffect(() => {
    onBusy(pending);
    return () => onBusy(false);
  }, [pending, onBusy]);
  useEffect(() => {
    if (state.status === "saved") onDone();
  }, [state, onDone]);
  return (
    <form action={run} className="pf-confirm-form">
      {Object.entries(fields).map(([name, value]) => (
        <input type="hidden" name={name} value={value} key={name} />
      ))}
      <DialogBody>
        <div className="pf-confirm-body" id={bodyId}>{body}</div>
        <InlineError>{state.status === "error" ? state.message : undefined}</InlineError>
      </DialogBody>
      <DialogActions>
        <Button data-cancel onClick={onClose} disabled={pending}>Cancel</Button>
        <Button type="submit" variant="danger" loading={pending} loadingLabel="Saving">
          {confirmLabel}
        </Button>
      </DialogActions>
    </form>
  );
}

// The confirmation modal (design spec 3.17): the title and the body text, Cancel focused first, Escape cancels (not while the action runs, when Cancel is disabled too), the confirm button
// reads "Saving" while the action runs. The form exists only while open, so it is fresh every time. There is no Close button; Cancel is the close. Used for Remove and Block.
export function ConfirmDialog(props: Readonly<Props>) {
  const { open, onClose, title } = props;
  const bodyId = useId();
  const [busy, setBusy] = useState(false);

  return (
    <Dialog open={open} onClose={onClose} title={title} size="confirm" variant="danger" initialFocus="button[data-cancel]" describedBy={bodyId} busy={busy}>
      {open ? <ConfirmForm {...props} bodyId={bodyId} onBusy={setBusy} /> : null}
    </Dialog>
  );
}
