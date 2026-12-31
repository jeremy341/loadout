"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogActions, DialogBody } from "@/components/ui/Dialog";
import { InlineError } from "@/components/ui/InlineError";
import type { FormState } from "@/lib/platform/actions";
import { deleteJournalEntry } from "@/lib/platform/journal-actions";

const idle: FormState = { status: "idle" };

// Delete one entry after a confirm in the one dialog. The server checks the owner and that the journal is still open.
export function DeleteJournalEntry({ id, title, after, label }: Readonly<{ id: string; title: string; after?: string; label?: string }>) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const bodyId = useId();

  function remove() {
    setMessage(null);
    start(async () => {
      const data = new FormData();
      data.set("entryId", id);
      const result = await deleteJournalEntry(idle, data);
      setOpen(false);
      if (result.status === "error") setMessage(result.message);
      // On the entry's own page there is nothing left to refresh, so it goes back to `after`.
      else if (after) router.push(after);
      else router.refresh();
    });
  }

  return (
    <>
      <Button variant="ghost" className="pf-op-delete" onClick={() => setOpen(true)} disabled={pending} aria-label={label ? undefined : `Delete entry ${title}`}>
        {pending ? "Deleting" : (label ?? "Delete")}
      </Button>
      <InlineError>{message}</InlineError>
      <Dialog open={open} onClose={() => setOpen(false)} title="Delete entry" size="confirm" variant="danger" initialFocus="button[data-cancel]" describedBy={bodyId} busy={pending}>
        <DialogBody>
          <p id={bodyId}>{`Delete the entry "${title}"? This cannot be undone.`}</p>
        </DialogBody>
        <DialogActions>
          <Button data-cancel onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
          <Button variant="danger" onClick={remove} loading={pending} loadingLabel="Deleting">Delete it</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
