"use client";

import { useActionState, useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Dialog, DialogActions, DialogBody } from "@/components/ui/Dialog";
import { Field, Input } from "@/components/ui/Field";
import { deleteProject, type FormState } from "@/lib/platform/actions";
import { deleteConfirmed } from "@/lib/platform/projects";
import "./project-settings.css";

const idle: FormState = { status: "idle" };

// The delete block: a danger button that opens a dialog where the project name is typed back before the delete button works. The
// server checks the name and the owner again, so this form is a convenience and not the guard.
export function DeleteProject({ id, title }: Readonly<{ id: string; title: string }>) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [state, action, pending] = useActionState(deleteProject, idle);
  const warningId = useId();
  const confirmError = state.status === "error" && state.field === "confirm" ? state.message : undefined;
  const generalError = state.status === "error" && !state.field ? state.message : undefined;
  const close = () => {
    setOpen(false);
    setTyped("");
  };

  return (
    <div className="pf-project-danger-content">
      <p className="pf-op-note">Deleting removes the project for good. This cannot be undone.</p>
      <Button variant="danger" onClick={() => setOpen(true)}>
        Delete project...
      </Button>
      <Dialog open={open} onClose={close} title="Delete project" variant="danger" initialFocus='input[name="confirm"]' describedBy={warningId} busy={pending}>
        <form action={action} className="pf-op-dialog-form">
          <DialogBody>
            <p id={warningId}>Deleting removes the project for good. This cannot be undone.</p>
            <input type="hidden" name="id" value={id} />
            <Field label={<>Type <strong>{title}</strong> to confirm</>} error={confirmError}>
              <Input name="confirm" type="text" autoComplete="off" value={typed} onChange={(event) => setTyped(event.target.value)} />
            </Field>
            {generalError ? <Callout tone="error" live title="Not deleted">{generalError}</Callout> : null}
          </DialogBody>
          <DialogActions>
            <Button onClick={close}>Cancel</Button>
            <Button type="submit" variant="danger" disabled={!deleteConfirmed(typed, title)} loading={pending} loadingLabel="Deleting">
              Permanently delete project
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </div>
  );
}
